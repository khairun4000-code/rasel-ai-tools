import argparse
import getpass
from http import HTTPStatus
from http.client import HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
import warnings
import webbrowser


HOST = '127.0.0.1'
PORT = 8890
SITE = Path(__file__).resolve().with_name('site')
MODEL = 'gemini-3.5-flash-lite'
ENDPOINT = f'https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent'
MAX_BODY_BYTES = 64 * 1024
MAX_RESPONSE_BYTES = 128 * 1024
MAX_MESSAGE_LENGTH = 5000
MAX_HISTORY_LENGTH = 16000
MAX_MESSAGES = 13
BLOCK_REASONS = {'SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY'}


class NoUpstreamRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def validated_messages(data):
    messages = data.get('messages') if isinstance(data, dict) else None
    if not isinstance(messages, list) or not 1 <= len(messages) <= MAX_MESSAGES or len(messages) % 2 == 0:
        raise ValueError('Invalid message count')

    contents = []
    total_length = 0
    for index, message in enumerate(messages):
        previous_role = 'assistant' if index % 2 else 'user'
        if not isinstance(message, dict) or message.get('role') != previous_role:
            raise ValueError('Invalid message role')
        content = message.get('content')
        if not isinstance(content, str) or not content.strip() or len(content) > MAX_MESSAGE_LENGTH:
            raise ValueError('Invalid message content')
        content = content.strip()
        total_length += len(content)
        if total_length > MAX_HISTORY_LENGTH:
            raise ValueError('History is too long')
        contents.append({
            'role': 'model' if previous_role == 'assistant' else 'user',
            'parts': [{'text': content}],
        })
    return contents


def call_gemini(api_key, contents):
    payload = {
        'systemInstruction': {'parts': [{'text': 'You are Rasel AI. Reply clearly in the language of the latest user question, including Bangla when it is used.'}]},
        'contents': contents,
        'generationConfig': {
            'candidateCount': 1,
            'maxOutputTokens': 600,
        },
    }
    request = Request(
        ENDPOINT,
        data=json.dumps(payload).encode('utf-8'),
        method='POST',
        headers={'Content-Type': 'application/json', 'x-goog-api-key': api_key},
    )
    opener = build_opener(ProxyHandler({}), NoUpstreamRedirect())
    try:
        with opener.open(request, timeout=25) as response:
            body = response.read(MAX_RESPONSE_BYTES + 1)
        if len(body) > MAX_RESPONSE_BYTES:
            return HTTPStatus.BAD_GATEWAY, {'error': 'unavailable'}
        data = json.loads(body)
        candidate = next(iter(data.get('candidates') or []), {})
        if (data.get('promptFeedback') or {}).get('blockReason') or candidate.get('finishReason') in BLOCK_REASONS:
            return HTTPStatus.UNPROCESSABLE_ENTITY, {'error': 'blocked'}
        parts = (candidate.get('content') or {}).get('parts', [])
        text = ''.join(part.get('text', '') for part in parts if not part.get('thought')).strip()
        if text:
            return HTTPStatus.OK, {'reply': text}
    except HTTPError as error:
        with error:
            if error.code == HTTPStatus.TOO_MANY_REQUESTS:
                return HTTPStatus.TOO_MANY_REQUESTS, {'error': 'quota'}
            if error.code in {HTTPStatus.UNAUTHORIZED, HTTPStatus.FORBIDDEN}:
                return HTTPStatus.UNAUTHORIZED, {'error': 'key'}
            if error.code == HTTPStatus.BAD_REQUEST:
                try:
                    details = json.loads(error.read(MAX_RESPONSE_BYTES)).get('error', {}).get('details', [])
                    if any(detail.get('reason', '').startswith('API_KEY_') for detail in details):
                        return HTTPStatus.UNAUTHORIZED, {'error': 'key'}
                except (ValueError, AttributeError, TypeError):
                    pass
    except (URLError, HTTPException, OSError, ValueError, AttributeError, TypeError):
        pass
    return HTTPStatus.BAD_GATEWAY, {'error': 'unavailable'}


class DashboardServer(ThreadingHTTPServer):
    def __init__(self, port, api_key):
        super().__init__((HOST, port), DashboardHandler)
        self.origin = f'http://{HOST}:{self.server_port}'
        self.allowed_host = f'{HOST}:{self.server_port}'
        self.api_key = api_key

    def get_request(self):
        connection, address = super().get_request()
        connection.settimeout(10)
        return connection, address


class DashboardHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.css': 'text/css',
        '.js': 'text/javascript',
        '.webp': 'image/webp',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

    def log_message(self, format, *args):
        # Chat activity and upstream failures stay out of the console.
        pass

    def end_headers(self):
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        super().end_headers()

    def host_allowed(self):
        return self.headers.get_all('Host') == [self.server.allowed_host]

    def send_head(self):
        path = Path(self.translate_path(self.path))
        if not self.host_allowed():
            self.send_error(HTTPStatus.FORBIDDEN)
            return None
        if not path.resolve().is_relative_to(SITE):
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(HTTPStatus.NOT_FOUND)
        return None

    def write_json(self, status, value):
        body = json.dumps(value).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        try:
            self.wfile.write(body)
        except OSError:
            # A cancelled browser request may disconnect while the AI is still generating.
            pass

    def do_POST(self):
        if self.path != '/api/chat':
            return self.write_json(HTTPStatus.NOT_FOUND, {'error': 'invalid'})
        if not self.host_allowed() or self.headers.get_all('Origin') != [self.server.origin]:
            return self.write_json(HTTPStatus.FORBIDDEN, {'error': 'invalid'})
        if self.headers.get_content_type() != 'application/json' or self.headers.get('Transfer-Encoding'):
            return self.write_json(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, {'error': 'invalid'})
        try:
            lengths = self.headers.get_all('Content-Length') or []
            if len(lengths) != 1 or not 0 < int(lengths[0]) <= MAX_BODY_BYTES:
                raise ValueError('Invalid body length')
            contents = validated_messages(json.loads(self.rfile.read(int(lengths[0]))))
        except (ValueError, OSError):
            return self.write_json(HTTPStatus.BAD_REQUEST, {'error': 'invalid'})
        return self.write_json(*call_gemini(self.server.api_key, contents))


def main():
    parser = argparse.ArgumentParser(description='Run personal Rasel AI chat on this computer.')
    parser.add_argument('--port', type=int, default=PORT)
    parser.add_argument('--open', action='store_true', help='open the local dashboard in your browser')
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535 or args.port == 8765:
        parser.error('Set an available local port other than 8765.')
    if not (SITE / 'index.html').is_file():
        parser.exit(1, 'Rasel AI site files were not found.\n')

    api_key = os.environ.get('GEMINI_API_KEY', '').strip()
    if not api_key:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('error', getpass.GetPassWarning)
                api_key = getpass.getpass('Gemini API key (hidden): ').strip()
        except (EOFError, getpass.GetPassWarning):
            parser.exit(1, 'Open in an interactive terminal to enter a Gemini API key securely.\n')
        except KeyboardInterrupt:
            parser.exit(1, '\nLaunch cancelled.\n')
    if not api_key or not api_key.isascii() or not api_key.isprintable() or any(character.isspace() for character in api_key):
        parser.exit(1, 'A valid Gemini API key is required.\n')

    try:
        with DashboardServer(args.port, api_key) as server:
            print(f'Rasel AI is ready at {server.origin}/', flush=True)
            if args.open:
                webbrowser.open(f'{server.origin}/')
            server.serve_forever()
    except OSError:
        parser.exit(1, 'Could not start the local server. Check that the port is available.\n')
    except KeyboardInterrupt:
        print('\nRasel AI stopped.')


if __name__ == '__main__':
    main()
