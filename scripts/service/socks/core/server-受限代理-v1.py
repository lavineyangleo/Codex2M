"""Authenticated SOCKS5 CONNECT gateway to one explicitly configured local tunnel.

No DNS resolver, arbitrary forwarding, UDP relay, or SOCKS BIND is exposed.
"""
import argparse
import asyncio
import hmac
import ipaddress
import json
import logging
from pathlib import Path


class Gateway:
    def __init__(self, config):
        self.config = config
        self.active = 0

    async def exact(self, reader, count):
        return await asyncio.wait_for(reader.readexactly(count), timeout=10)

    @staticmethod
    async def reply(writer, code):
        writer.write(bytes([5, code, 0, 1, 127, 0, 0, 1, 0, 0]))
        await writer.drain()

    async def authenticate(self, reader, writer):
        version, count = await self.exact(reader, 2)
        if version != 5 or count == 0:
            return False
        methods = await self.exact(reader, count)
        if 2 not in methods:
            writer.write(b'\x05\xff'); await writer.drain(); return False
        writer.write(b'\x05\x02'); await writer.drain()
        version, count = await self.exact(reader, 2)
        if version != 1 or count == 0:
            return False
        username = await self.exact(reader, count)
        length = (await self.exact(reader, 1))[0]
        if length == 0:
            return False
        password = await self.exact(reader, length)
        valid_user = hmac.compare_digest(username, self.config['username'].encode())
        valid_password = hmac.compare_digest(password, self.config['password'].encode())
        valid = valid_user & valid_password
        if not valid:
            await asyncio.sleep(0.5)
        writer.write(b'\x01\x00' if valid else b'\x01\x01'); await writer.drain()
        return valid

    async def pump(self, reader, writer):
        while True:
            data = await asyncio.wait_for(reader.read(65536), timeout=900)
            if not data:
                if writer.can_write_eof():
                    writer.write_eof(); await writer.drain()
                return
            writer.write(data)
            await asyncio.wait_for(writer.drain(), timeout=60)

    async def handle(self, reader, writer):
        if self.active >= 128:
            writer.close(); return
        self.active += 1
        upstream = None
        tasks = []
        try:
            if not await self.authenticate(reader, writer):
                return
            version, command, reserved, atyp = await self.exact(reader, 4)
            if version != 5 or reserved != 0:
                return
            if command != 1:
                await self.reply(writer, 7); return
            if atyp == 1:
                host = str(ipaddress.IPv4Address(await self.exact(reader, 4)))
            elif atyp == 3:
                length = (await self.exact(reader, 1))[0]
                host = (await self.exact(reader, length)).decode('ascii')
            elif atyp == 4:
                host = str(ipaddress.IPv6Address(await self.exact(reader, 16)))
            else:
                await self.reply(writer, 8); return
            port = int.from_bytes(await self.exact(reader, 2), 'big')
            if host != self.config['allowedHost'] or port != self.config['allowedPort']:
                await self.reply(writer, 2); return
            try:
                remote_reader, upstream = await asyncio.wait_for(
                    asyncio.open_connection('127.0.0.1', self.config['tunnelPort']), timeout=10)
            except OSError:
                await self.reply(writer, 5); return
            await self.reply(writer, 0)
            tasks = [asyncio.create_task(self.pump(reader, upstream)), asyncio.create_task(self.pump(remote_reader, writer))]
            await asyncio.gather(*tasks)
        except (OSError, TimeoutError, asyncio.IncompleteReadError, UnicodeError, ValueError):
            pass
        finally:
            for task in tasks:
                if not task.done(): task.cancel()
            if tasks: await asyncio.gather(*tasks, return_exceptions=True)
            for stream in (upstream, writer):
                if stream:
                    stream.close()
                    try: await asyncio.wait_for(stream.wait_closed(), timeout=3)
                    except (OSError, TimeoutError): pass
            self.active -= 1


async def main(config):
    gateway = Gateway(config)
    server = await asyncio.start_server(gateway.handle, config.get('bind', '0.0.0.0'), config['port'], limit=131072)
    logging.warning('Codex SOCKS5 gateway ready on port %d; only the configured Codex destination is allowed', config['port'])
    async with server: await server.serve_forever()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--config', required=True, type=Path)
    config = json.loads(parser.parse_args().config.read_text())
    assert 1 <= config['port'] <= 65535 and 1 <= config['tunnelPort'] <= 65535
    assert 1 <= config['allowedPort'] <= 65535
    ipaddress.IPv4Address(config['allowedHost'])
    assert 1 <= len(config['username'].encode()) <= 255 and 16 <= len(config['password'].encode()) <= 255
    asyncio.run(main(config))
