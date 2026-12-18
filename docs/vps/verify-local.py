"""Manual connectivity diagnostic, using fixed synthetic inputs."""
import sys, http.client, json, pathlib, secrets, socket, ssl, uuid
try:
    context = ssl.create_default_context(cafile=str(pathlib.Path.home()/'.config/aero-service/tls.pem'))
    client = http.client.HTTPSConnection('agent.aero.invalid',47822,context=context,timeout=135)
    client.sock = context.wrap_socket(socket.create_connection(('127.0.0.1',47822),timeout=135),server_hostname='agent.aero.invalid')
    nonce=str(uuid.uuid4())
    code='AERO_'+secrets.token_hex(5)
    body=dict(chat=True,goal='Верни в поле text только '+code,nonce=nonce,context=dict(items=[]),history=[])
    route='/chat'
    if len(sys.argv)>1:
        route='/files'
        code='7385-'+secrets.token_hex(3)
        body['goal']='Прочти четыре цифры на картинке. Верни только эти цифры, дефис и содержимое текстового файла. Без пробелов.'
        body['files']=[dict(name='card.jpg',type='image/jpeg',data=sys.argv[1]),
                       dict(name='ending.txt',type='text/plain',data=code[5:])]
    client.request('POST',route,json.dumps(body),{'Content-Type':'application/json'})
    response=client.getresponse()
    if response.status==422: raise SystemExit(42)
    if response.status!=200: raise ValueError()
    data=json.load(response)
    action=json.loads(data['result'])
    if action.get('text','').strip()!=code: raise SystemExit(43)
    if action['turn']!=nonce or action['op']!='done' or action['text']!=code or data['usage']['hours']>=100: raise ValueError()
    print('LIVE_REPLY')
except Exception:
    raise SystemExit(1)
