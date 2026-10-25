"""Use the configured C2A skill package for one reference-image request.

Set PYTHONPATH to the installed skill's scripts directory. Credentials are read
only from the environment; neither credentials nor raw image data are printed.
"""

import argparse
import base64
import json
import os
from pathlib import Path

from PIL import Image
from c2a_image.core import build_request
from c2a_image.infra import call, endpoint_url
from c2a_image.services import save_result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--prompt-file', type=Path, required=True)
    parser.add_argument('--reference', type=Path, action='append', required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--size', default='1024x1024')
    parser.add_argument('--timeout', type=int, default=600)
    args = parser.parse_args()
    key = os.environ.get('C2A_API_KEY') or os.environ.get('IMAGE_API_KEY')
    try:
        if not key:
            raise ValueError('C2A_API_KEY or IMAGE_API_KEY is required')
        prompt = args.prompt_file.read_text(encoding='utf-8-sig')
        payload = build_request(prompt, 'gpt-6.1-sol', 'gpt-image-2', {
            'size': args.size,
            'quality': 'high',
            'output_format': 'png',
            'background': 'transparent',
        })
        for path in args.reference:
            with Image.open(path) as source:
                source.verify()
                mime = Image.MIME[source.format]
            encoded = base64.b64encode(path.read_bytes()).decode('ascii')
            payload['input'][0]['content'].append({
                'type': 'input_image',
                'image_url': f'data:{mime};base64,{encoded}',
            })
        args.out.mkdir(parents=True, exist_ok=False)
        (args.out / 'request.json').write_text(
            json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf-8')
        print('One C2A reference-image request started; no automatic retries.', flush=True)
        status, raw = call(
            endpoint_url('https://c2a.jiaopilot.com/v1/responses'),
            key, payload, False, args.timeout)
        raw = raw.replace(key, '[REDACTED]')
        (args.out / 'response.txt').write_text(raw, encoding='utf-8')
        result = save_result(args.out, payload, status, raw)
        print(json.dumps(result, ensure_ascii=True, indent=2), flush=True)
        return 0 if result['success'] else 1
    except Exception as error:
        message = str(error)
        if key:
            message = message.replace(key, '[REDACTED]')
        print(json.dumps({'success': False, 'error': message}, ensure_ascii=True), flush=True)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
