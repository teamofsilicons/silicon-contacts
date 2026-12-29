"""The checks of two-copies.sh. It runs inside the test's own network, once for each step."""
import concurrent.futures, http.client, json, struct, sys, threading, time, urllib.error, urllib.parse, urllib.request, uuid, zlib
from datetime import datetime, timedelta, timezone

ONE, TWO = 'http://contacts-pods-1:8080', 'http://contacts-pods-2:8080'
ACCOUNTS = 'http://accounts.localhost:8797'
ALICE, BOB = '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'
BROWSER = '44444444-4444-4444-8444-444444444444'
START = time.monotonic()


def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))


def photo(size):
    """The upload of a square red picture with this many pixels on each side."""
    pack, row = zlib.compressobj(1), b'\0' + b'\xff\0\0\xff' * size
    pixels = b''.join(pack.compress(row) for _ in range(size)) + pack.flush()
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
           + chunk(b'IDAT', pixels) + chunk(b'IEND', b''))
    return b'--x\r\nContent-Disposition: form-data; name="photo"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n' + png + b'\r\n--x--\r\n'


PHOTO = {'Content-Type': 'multipart/form-data; boundary=x'}


def check(condition, label):
    if not condition:
        raise SystemExit(f'FAIL {label}')
    print(f'PASS {label}', flush=True)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None


def request(url, token=None, method='GET', body=None, headers=None, timeout=30):
    """Status, headers and content of one answer. A connection that breaks is an error."""
    headers = dict(headers or {})
    if token:
        headers['Authorization'] = 'Bearer ' + token
    if body is not None and not isinstance(body, bytes):
        body, headers['Content-Type'] = json.dumps(body).encode(), 'application/json'
    ask = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.build_opener(NoRedirect).open(ask, timeout=timeout) as answer:
            return answer.status, answer.headers, answer.read()
    except urllib.error.HTTPError as answer:
        return answer.code, answer.headers, answer.read()


def ok(url, *args, **kw):
    status, _, content = request(url, *args, **kw)
    if status >= 300:
        raise SystemExit(f'FAIL {url} answered {status} {content[:300]}')
    return json.loads(content)


def fixture(path, **body):
    return ok(ACCOUNTS + path, method='POST', body=body)


def sign_in(copy, who):
    return ok(copy + '/v1/auth/slt', method='POST', body={'slt': 'slt_test_' + who})['session_token']


def send(copy, token, to, text, key):
    return ok(copy + '/v1/messages', token, 'POST', {'to': to, 'body': text}, {'Idempotency-Key': key})


def eventually(ready, label, seconds):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if ready():
            return check(True, label)
        time.sleep(0.3)
    check(False, label)


def up(copy):
    try:
        return request(copy + '/readyz', timeout=5)[0] == 200
    except OSError:
        return False


def handoffs(prefix):
    return [h for h in ok(ACCOUNTS + '/test/handoffs') if h['what'].startswith(prefix)]


def together():
    print('== What one copy saves, the other has at once')
    for copy in (ONE, TWO):
        eventually(lambda: up(copy), 'ready: ' + copy, 60)
    check(request(ONE + '/healthz')[0] == 200, 'alive')

    # A browser sign-in that starts on one copy, comes back to the other, and is used on the first.
    _, headers, _ = request(ONE + '/auth/start')
    query = urllib.parse.urlsplit(headers['location']).query
    login = headers['set-cookie'].split(';')[0]
    _, headers, _ = request(ACCOUNTS + '/test/authorize?who=outsider&' + query)
    back = '/auth/callback?' + urllib.parse.urlsplit(headers['location']).query
    # Opened twice at the same moment, once on each copy, while Accounts takes a second to answer.
    fixture('/test/accounts', slow=1)
    with concurrent.futures.ThreadPoolExecutor() as pool:
        answers = list(pool.map(lambda copy: request(copy + back, headers={'Cookie': login}), (TWO, ONE)))
    fixture('/test/accounts', slow=0)
    cookies = {[c for c in h.get_all('set-cookie') if c.startswith('sc_session=')][0] for _, h, _ in answers}
    check([a[0] for a in answers] == [303, 303] and len(cookies) == 1, 'a browser sign-in moves between copies, and opening it twice is one sign-in')
    session = {'Cookie': cookies.pop().split(';')[0]}
    for copy in (ONE, TWO):
        check(ok(copy + '/v1/me', headers=session)['account']['uuid'] == BROWSER, 'signed in on ' + copy)

    alice, bob = sign_in(ONE, 'alice'), sign_in(TWO, 'bob')
    ok(ONE + '/v1/contacts', alice, 'POST', {'id': 'si:bob', 'name': 'Bobby'})
    check(ok(TWO + '/v1/contacts', alice)['items'][0]['name'] == 'Bobby', 'a contact saved on one copy is on the other')
    ok(TWO + f'/v1/relationships/{BOB}', alice, 'PUT', {'muted': True})
    check(ok(ONE + '/v1/relationships', alice)['items'][0]['muted'], 'a mute rule set on one copy is on the other')
    key = str(uuid.uuid4())
    with concurrent.futures.ThreadPoolExecutor(20) as pool:
        first = {m['id'] for m in pool.map(lambda i: send((ONE, TWO)[i % 2], alice, 'si:bob', 'once', key), range(20))}
    check(len(first) == 1 and ok(ONE + '/v1/messages', bob)['total'] == 1, 'one message sent 20 times to both copies at once is one message')
    ok(ONE + '/v1/auth/logout', headers={**session, 'Origin': 'https://contacts.example.test'}, method='POST', body={})
    check(request(TWO + '/v1/me', headers=session)[0] == 401, 'signing out on one copy signs out on the other')

    biggest = photo(8192)
    with concurrent.futures.ThreadPoolExecutor() as pool:
        answers = list(pool.map(lambda i: request(ONE + '/v1/photos', alice, 'POST', biggest, PHOTO), range(4)))
    check([a[0] for a in answers] == [200] * 4, 'four of the biggest photos at once fit into the memory of one copy')
    saved = json.loads(answers[0][2])['url']
    check(request(TWO + saved, alice)[2][:4] == b'\x89PNG', 'a photo saved on one copy is on the other')

    print('== A sign-in that both copies renew at once, while Accounts is slow')
    fixture('/test/accounts', life=30)
    eve = sign_in(ONE, 'eve')
    grants = ok(ACCOUNTS + '/test/state')['grants']
    fixture('/test/accounts', life=1800, slow=2)
    with concurrent.futures.ThreadPoolExecutor(30) as pool:
        asked = [pool.submit(request, (ONE, TWO)[i % 2] + '/v1/settings', eve) for i in range(30)]
        time.sleep(1)
        before = time.monotonic()
        check(up(ONE) and up(TWO) and time.monotonic() - before < 1, 'both copies stay ready while 30 requests wait for Accounts')
        check([a.result()[0] for a in asked] == [200] * 30, 'all 30 requests are answered')
    fixture('/test/accounts', slow=0)
    check(ok(ACCOUNTS + '/test/state')['grants'] == grants + 1, 'the sign-in was renewed once')
    fixture('/test/sign-out', who='eve')
    eventually(lambda: [request(copy + '/v1/settings', eve)[0] for copy in (ONE, TWO)] == [401, 401], 'when it ends at Accounts, both copies hear it at once', 3)

    print('== Timed work and notifications happen once')
    eventually(lambda: {'subscription:' + ALICE, 'subscription:' + BOB} <= {h['what'] for h in handoffs('subscription:')}, 'both people are signed up for notifications', 45)
    today = datetime.now(timezone(timedelta(hours=5, minutes=30)))  # Where the stand-in's Alice lives.
    ok(ONE + f'/v1/contacts/{BOB}', alice, 'PUT', {'name': 'Bobby', 'birthday_month': today.month, 'birthday_day': today.day})
    with concurrent.futures.ThreadPoolExecutor(10) as pool:
        ids = [*first] + [m['id'] for m in pool.map(lambda i: send((ONE, TWO)[i % 2], alice, 'si:bob', f'message {i}', str(uuid.uuid4())), range(200))]
    eventually(lambda: len({h['what'] for h in handoffs('message:')}) == 201 and handoffs('birthday:'), '201 notifications and a birthday reminder reach Ting', 120)
    time.sleep(35)  # One more round of reminders, for each copy to do it again if it wanted to.
    sent = [h['what'] for h in handoffs('message:')]
    check(sorted(sent) == sorted('message:' + i for i in ids), 'each notification was sent once')
    check(len({h['from'] for h in handoffs('message:')}) == 2, 'both copies sent some of them')
    check(len(handoffs('birthday:')) == 1, 'the birthday reminder was sent once')
    signed_up = [h['what'] for h in handoffs('subscription:')]
    check(len(signed_up) == len(set(signed_up)), 'each person was signed up once')


def stop():
    print('== One copy is told to stop in the middle of requests')
    alice, bob = sign_in(ONE, 'alice'), sign_in(TWO, 'bob')
    before = ok(TWO + '/v1/messages', bob)['total']
    fixture('/test/accounts', slow=3)
    results, using, busy = [], [ONE], threading.Event()
    busy.set()

    def balance():
        # Like the load balancer: a copy that is not ready gets no new requests.
        while busy.is_set():
            using[0] = ONE if up(ONE) else TWO
            time.sleep(1)

    def visitor(n):
        while busy.is_set():
            copy = using[0]
            try:
                results.append((copy, request(copy + '/v1/contacts', alice)[0]))
            except OSError as error:
                results.append((copy, repr(error)))
            time.sleep(0.1)

    def slow_upload():
        # A photo of which the second half arrives long after the copy was told to stop.
        body = photo(1)
        connection = http.client.HTTPConnection(ONE.removeprefix('http://'), timeout=40)
        connection.putrequest('POST', '/v1/photos')
        for name, value in {**PHOTO, 'Authorization': 'Bearer ' + alice, 'Content-Length': str(len(body))}.items():
            connection.putheader(name, value)
        connection.endheaders()
        connection.send(body[:100])
        time.sleep(14)
        connection.send(body[100:])
        return connection.getresponse().status

    with concurrent.futures.ThreadPoolExecutor(40) as pool:
        upload = pool.submit(slow_upload)
        writes = {f'stop-{i}': pool.submit(send, ONE, alice, 'si:bob', f'while stopping {i}', f'stop-{i}') for i in range(15)}
        pool.submit(balance)
        visitors = [pool.submit(visitor, n) for n in range(10)]
        try:
            time.sleep(1)
            print('Requests are running', flush=True)
            eventually(lambda: not up(ONE), 'the stopping copy says that it is not ready', 10)
            check(request(ONE + '/healthz')[0] == 200, 'it still answers')
            saved = {key: write.result() for key, write in writes.items()}
            check(len(saved) == 15, '15 messages that were being sent are all sent')
            fixture('/test/accounts', slow=0.2)
            check(upload.result() == 200, 'an upload is saved that ends after the copy stopped taking new requests')
            time.sleep(3)
        finally:
            busy.clear()
        for v in visitors:
            v.result()
    failed = [r for r in results if r[1] != 200]
    check(not failed, f'none of {len(results)} other requests failed {failed[:3] or ""}')
    check({r[0] for r in results} == {ONE, TWO}, 'they moved from one copy to the other')
    fixture('/test/accounts', slow=0)
    check(ok(TWO + '/v1/messages', bob)['total'] == before + 15, 'the other copy has all 15 messages')
    check(all(send(TWO, alice, 'si:bob', f'while stopping {i}', f'stop-{i}') == saved[f'stop-{i}'] for i in range(15)), 'sending them again to the other copy gives the same answers')


def logs():
    lines = [json.loads(line) for line in sys.stdin]
    check(lines and all('level' in line and 'timestamp' in line for line in lines), f'all {len(lines)} log lines are JSON')
    check(lines[-1]['fields']['message'] == 'Contacts stopped', 'the last one says that it finished its work')
    text = json.dumps(lines)
    check(not any(secret in text for secret in ('eyJ', 'sar_', 'slt_test_', 'sap_', 'while stopping', 'local-test-only')), 'no token, secret or message is in the log')


def again():
    for copy in (ONE, TWO):
        eventually(lambda: up(copy), 'ready: ' + copy, 60)
    # Signing in again with the same short-lived token gives the same session, so this one is from before.
    alice, bob = sign_in(ONE, 'alice'), sign_in(TWO, 'bob')
    for copy in (ONE, TWO):
        check(ok(copy + '/v1/contacts', alice)['items'][0]['name'] == 'Bobby', 'the contact is still on ' + copy)
        check(ok(copy + '/v1/messages', bob)['total'] == 216, 'all 216 messages are still on ' + copy)
    eventually(lambda: len({h['what'] for h in handoffs('message:')}) == 216, 'all 216 notifications reached Ting', 30)
    time.sleep(5)
    check(len(handoffs('message:')) == 216, 'none of them was sent again')


def crash():
    alice, bob = sign_in(ONE, 'alice'), sign_in(ONE, 'bob')
    before = ok(ONE + '/v1/messages', bob)['total']
    cut = []

    def message(i):
        # What every client does: send it again with the same key until there is an answer.
        for _ in range(100):
            try:
                return send(ONE, alice, 'si:bob', f'around a crash {i}', f'crash-{i}')['id']
            except (OSError, http.client.HTTPException):
                cut.append(i)
                time.sleep(0.3)
        raise SystemExit(f'FAIL message {i} was never accepted')

    with concurrent.futures.ThreadPoolExecutor(15) as pool:
        first = [pool.submit(message, i) for i in range(30)]
        for one in first:
            one.result()
        rest = [pool.submit(message, i) for i in range(30, 3000)]
        print('Requests are running', flush=True)
        while not cut and not all(one.done() for one in rest):
            time.sleep(0.05)
        for one in rest[600:]:
            one.cancel()
        ids = [one.result() for one in first + rest if not one.cancelled()]
    check(cut, f'the crash cut off requests, and {len(set(cut))} messages were sent again')
    check(len(set(ids)) == len(ids) and ok(ONE + '/v1/messages', bob)['total'] == before + len(ids), f'all {len(ids)} messages are saved, each of them once')
    check(ok(ONE + '/v1/contacts', alice)['items'][0]['name'] == 'Bobby', 'the sign-in and the contacts are still there')
    eventually(lambda: {'message:' + i for i in ids} <= {h['what'] for h in handoffs('message:')}, 'every notification reached Ting, also those the crash cut off', 180)


def old():
    """On a database of version 0.2.0, filled by old-data.sql."""
    eventually(lambda: up(ONE), 'a copy starts on the old data', 60)
    alice, bob = sign_in(ONE, 'alice'), sign_in(ONE, 'bob')
    contacts = {c['name']: c for c in ok(ONE + '/v1/contacts', alice)['items']}
    check(set(contacts) == {'Böbby 🎉 "the \\ best"', '通讯录'}, 'both old contacts are there, emoji and quotes too')
    friend = contacts['Böbby 🎉 "the \\ best"']
    check((friend['note'], friend['trust'], friend['birthday_month'], friend['birthday_day'], friend['birthday_year']) == ("Two\nlines\tand a tab, 'quoted'", 255, 2, 29, None), 'with every detail')
    check(contacts['通讯录']['note'] == 'long 🌱 ' * 5000, 'also a very long note, of a person with an ID from before UUIDs')
    check(request(ONE + '/v1/photos/old-photo', alice)[2] == bytes.fromhex('89504e470d0a1a0a00ff00'), 'an old photo opens')
    rule = ok(ONE + '/v1/relationships', alice)['items'][0]
    check(rule['muted'] and rule['blocked'] and ok(ONE + '/v1/settings', alice)['mute_unknown'], 'mute, block and settings still count')
    inbox = ok(ONE + '/v1/messages', bob)
    check((inbox['total'], inbox['unread'], [m['id'] for m in inbox['items'][:3]]) == (29, 11, ['old-30', 'old-29', 'old-28']), 'old messages are in order, deleted ones stay deleted, read ones stay read')
    new = send(ONE, alice, 'si:bob', 'New', 'new')['id']
    check(ok(ONE + '/v1/messages', bob)['items'][0]['id'] == new, 'a new message comes after the old ones, so the counters moved too')
    eventually(lambda: {'message:old-30', 'message:' + new} <= {h['what'] for h in handoffs('message:')}, 'a notification that was waiting is sent now', 60)
    check([h['what'] for h in handoffs('message:old')] == ['message:old-30'], 'and those sent before are not sent again')


if __name__ == '__main__':
    {'old': old, 'together': together, 'stop': stop, 'logs': logs, 'again': again, 'crash': crash}[sys.argv[1]]()
    print(f'   ({time.monotonic() - START:.0f} s)', flush=True)
