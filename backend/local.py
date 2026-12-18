from app import handler
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
class Local(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.reply(204,'')
    def reply(self,status,body):
        self.send_response(status)
        self.send_header('Access-Control-Allow-Origin','http://localhost:5173')
        self.send_header('Access-Control-Allow-Headers','content-type')
        self.send_header('Access-Control-Allow-Methods','POST, GET, OPTIONS')
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(body.encode())
    def run_api(self):
        if (self.command,self.path) not in [('GET','/health'),('GET','/state'),('POST','/simulate')]:
            return self.reply(404,'{}')
        r=handler(dict(rawPath=self.path,body=self.rfile.read(int(self.headers.get('Content-Length',0))).decode()),None)
        self.reply(r['statusCode'],r['body'])
    do_GET=do_POST=run_api
if __name__=='__main__': ThreadingHTTPServer(('127.0.0.1',8000),Local).serve_forever()
