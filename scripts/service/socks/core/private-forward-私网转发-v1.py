"""Bridge one private loopback alias to the SSH reverse port, without proxying arbitrary targets."""
import asyncio
import ipaddress
import os


async def copy(reader, writer):
    while chunk := await reader.read(65536):
        writer.write(chunk)
        await writer.drain()
    if writer.can_write_eof():
        writer.write_eof()
        await writer.drain()


async def handle(reader, writer):
    upstream = None
    tasks = []
    try:
        remote, upstream = await asyncio.wait_for(asyncio.open_connection('127.0.0.1', 13000), timeout=10)
        tasks = [asyncio.create_task(copy(reader, upstream)), asyncio.create_task(copy(remote, writer))]
        await asyncio.wait_for(asyncio.gather(*tasks), timeout=3600)
    except (OSError, TimeoutError, asyncio.IncompleteReadError):
        pass
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        for stream in (upstream, writer):
            if stream:
                stream.close()
                try:
                    await asyncio.wait_for(stream.wait_closed(), timeout=3)
                except (OSError, TimeoutError):
                    pass


async def main():
    address = ipaddress.IPv4Address(os.environ['CODEX2M_DESKTOP_IP'])
    if address not in ipaddress.IPv4Network('10.0.0.0/8'):
        raise ValueError('Set CODEX2M_DESKTOP_IP to the private overlay address')
    server = await asyncio.start_server(handle, str(address), 5659, limit=131072)
    async with server:
        await server.serve_forever()


if __name__ == '__main__':
    asyncio.run(main())
