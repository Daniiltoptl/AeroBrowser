"""Manual connectivity diagnostic, only when the external check fails."""
import http.client, json, pathlib, secrets, socket, ssl, uuid
try:
    context = ssl.create_default_context(cafile=str(pathlib.Path.home()/'.config/aero-service/tls.pem'))
    client = http.client.HTTPSConnection('agent.aero.invalid',47822,context=context,timeout=135)
    client.sock = context.wrap_socket(socket.create_connection(('127.0.0.1',47822),timeout=135),server_hostname='agent.aero.invalid')
    nonce=str(uuid.uuid4())
    code='AERO_'+secrets.token_hex(5)
    body=dict(chat=True,goal='Верни в поле text только '+code,nonce=nonce,context=dict(items=[]),history=[])
    client.request('POST','/chat',json.dumps(body),{'Content-Type':'application/json'})
    response=client.getresponse()
    if response.status!=200: raise ValueError()
    data=json.load(response)
    action=json.loads(data['result'])
    if action['turn']!=nonce or action['op']!='done' or action['text']!=code or data['usage']['hours']>=100: raise ValueError()
    print('LIVE_REPLY')
except Exception:
    raise SystemExit(1)
