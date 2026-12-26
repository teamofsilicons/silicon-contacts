"""The questions of measure.sh. It runs inside the measurement's own network."""
import concurrent.futures, http.client, json, statistics, sys, time, urllib.error, urllib.request

COPY, ACCOUNTS = 'contacts-measure-1:8080', 'http://accounts.localhost:8797'


def ask(url, token=None, method='GET', body=None):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    data = json.dumps(body).encode() if body is not None else None
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers, method=method), timeout=60) as answer:
            return answer.status, json.load(answer)
    except urllib.error.HTTPError as answer:
        return answer.code, None


def contacts(path, *a, **kw):
    return ask(f'http://{COPY}{path}', *a, **kw)


def cost(action):
    """How many requests something needs: to Contacts, and from there to Accounts."""
    ask(ACCOUNTS + '/test/asked')
    requests = action()
    asked = ask(ACCOUNTS + '/test/asked')[1]
    asked.pop('people', None)
    return f'{requests} to Contacts, {sum(asked.values())} from there to Accounts'


def speed(path, token, seconds=12):
    """Eight visitors ask one after the other, each on one connection."""
    end = time.monotonic() + seconds

    def visitor(_):
        connection, times = http.client.HTTPConnection(COPY, timeout=60), []
        while time.monotonic() < end:
            start = time.monotonic()
            connection.request('GET', path, headers={'Authorization': 'Bearer ' + token})
            answer = connection.getresponse()
            answer.read()
            if answer.status != 200:
                raise SystemExit(f'{path} answered {answer.status}')
            times.append(time.monotonic() - start)
        return times

    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        times = sorted(t for one in pool.map(visitor, range(8)) for t in one)
    return f'{len(times) / seconds:.0f} a second, middle {statistics.median(times) * 1000:.0f} ms, slowest 5 in 100 over {times[int(len(times) * 0.95)] * 1000:.0f} ms'


ask(ACCOUNTS + '/test/directory', method='POST', body={'enabled': True})
crowd = ask(ACCOUNTS + '/test/people', method='POST', body={'count': 200})[1]
me = ask(ACCOUNTS + '/test/app-access', method='POST', body={'who': 'alice'})[1]['access_token']
with concurrent.futures.ThreadPoolExecutor(8) as pool:
    for status, _ in pool.map(lambda n: contacts('/v1/contacts', me, 'POST', {'id': crowd[n], 'name': f'Person {n}', 'note': 'n' * 100}), range(100)):
        assert status == 200, status
    for n in range(30):
        request = urllib.request.Request(f'http://{COPY}/v1/messages', method='POST', data=json.dumps({'to': crowd[n], 'body': 'Hello'}).encode(),
                                         headers={'Authorization': 'Bearer ' + me, 'Content-Type': 'application/json', 'Idempotency-Key': str(n)})
        assert urllib.request.urlopen(request, timeout=60).status == 200


def known_people():
    """Another app shows 20 people it works with. Half of them are saved contacts."""
    wanted = crowd[90:110]
    if contacts('/v1/lookup', me, 'POST', {'ids': wanted})[0] == 200:
        return 1
    ask(ACCOUNTS + '/test/asked')
    requests = 0
    for uuid in wanted:
        requests += 1
        if contacts('/v1/contacts/' + uuid, me)[0] == 404:
            requests += 1
            contacts('/v1/lookup?q=' + uuid, me)
    return requests


def times(path, n):
    for _ in range(n):
        assert contacts(path, me)[0] == 200
    return n


print('Another app shows 20 people:', cost(known_people))
print('The website is open for a minute:', cost(lambda: times('/v1/conversations', 12)))
print('Waiting for old names', flush=True)
time.sleep(3)
print('A list of 100 contacts with old names:', cost(lambda: times('/v1/contacts?limit=200', 1)))
print('List 100 contacts:', speed('/v1/contacts?limit=200', me))
print('Read the inbox:', speed('/v1/conversations', me))
print('Read a setting:', speed('/v1/settings', me), flush=True)
sys.exit(0)
