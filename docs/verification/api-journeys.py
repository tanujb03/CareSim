"""Traces 12 journeys through the contract. Every value a page sends must come from an earlier answer,
from the person ("typed"), from the browser itself ("made") or from the invitation they were given ("told").
Reads 03-api-contract.md only, so it fails if a field is renamed or missing."""
import re, sys
T = open(sys.argv[1] if len(sys.argv) > 1 else '../03-api-contract.md', encoding='utf-8').read()
shape = {m[1]: m[2] for m in re.finditer(r'^\| \*\*([A-Z]\w+)\*\* \| (.*) \|$', T, re.M)}
route = {}
for m in re.finditer(r'^\| \*\*([a-z]\w*\.\w+)\*\*<br>`(\w+) ([^`]+)` \| ([^|]*) \| ([^|]*) \| ([^|]*) \|', T, re.M):
    route[m[1]] = dict(path=m[3], who=m[4], send=m[5], get=m[6])
def fields(text, seen=()):
    out = set(re.findall(r'`(\w+)`', text))
    for name in shape:
        if name not in seen and re.search(rf'(?<![`\w]){name}s?(?!\w)', re.sub(r'`[^`]*`', '', text)):
            out |= fields(shape[name], (*seen, name))
    return out
problems = []; steps = 0
def journey(name, *rows):
    global steps
    got = {}
    for rid, needs in rows:
        steps += 1
        if rid not in route: problems.append(f'{name}: no route {rid}'); continue
        accepts = fields(route[rid]['send']) | set(re.findall(r':(\w+)', route[rid]['path']))
        for field, src in needs.items():
            if field not in accepts: problems.append(f'{name}: {rid} does not accept {field}')
            if src in ('typed', 'made', 'told'): continue
            r, f = src.split('/')
            if r not in got: problems.append(f'{name}: {rid}.{field} needs {r}, not called yet')
            elif f not in got[r]: problems.append(f'{name}: {rid}.{field} needs {r} to return {f}')
        got[rid] = fields(route[rid]['get'])
        if rid in ('attempts.turn',): got[rid] |= fields(shape['TurnView']) | {'ended'}
        if rid.startswith('copilot.st'): got[rid] |= {'step', 'controlId', 'n', 'handover'}
conf = lambda: ('me.confirm', dict(route='made', path='made', bodyHash='made'))
journey('1 manager sets up a class', ('auth.activate', dict(login='told', code='told', newSecret='typed')), ('frameworks.list', {}), ('people.invite', dict(people='typed', roles='typed')), ('batches.create', dict(id='made', name='typed', frameworkId='frameworks.list/id', trainerIds='people.invite/id', memberIds='people.invite/id')))
journey('2 trainee joins', ('auth.activate', dict(login='told', code='told', newSecret='typed', adultConfirmed='typed')), ('me.consents', {}), conf(), ('me.giveConsent', dict(purpose='me.consents/purpose', wordingVersion='me.consents/wordingVersion', language='typed')), ('assignments.list', {}))
journey('3 trainer writes and publishes', ('auth.signIn', dict(login='typed', secret='typed')), ('scenarios.create', dict(id='made', title='typed')), ('versions.get', dict(id='scenarios.create/id', n='scenarios.create/n')), ('versions.save', dict(id='scenarios.create/id', n='versions.get/n', rev='versions.get/rev', content='typed')), ('versions.check', dict(id='scenarios.create/id', n='versions.get/n')), ('versions.submit', dict(id='scenarios.create/id', n='versions.get/n', note='typed')), conf(), ('versions.publish', dict(id='scenarios.create/id', n='versions.get/n')))
journey('4 reviewer decides', ('scenarios.list', dict(status='made')), ('versions.get', dict(id='scenarios.list/id', n='scenarios.list/n')), ('attempts.start', dict(id='made', kind='made', versionId='versions.get/id', language='versions.get/languages')), conf(), ('versions.decide', dict(id='scenarios.list/id', n='versions.get/n', decision='typed', reason='typed', languages='versions.get/languages')))
journey('5 trainer assigns', ('batches.list', {}), ('scenarios.list', dict(status='made')), ('assignments.create', dict(id='made', scenarioId='scenarios.list/id', version='scenarios.list/live', batchId='batches.list/id', due='typed', mode='typed')), ('assignments.open', dict(id='assignments.create/id')), ('assignments.update', dict(id='assignments.create/id', rev='assignments.create/rev', exceptions='typed')))
journey('6 trainee practises', ('assignments.list', {}), ('attempts.start', dict(id='made', kind='made', assignmentId='assignments.list/id', language='assignments.list/languages')), ('speech.toText', dict(language='attempts.start/language', attemptId='attempts.start/id', use='made')), ('attempts.turn', dict(id='attempts.start/id', turnId='made', n='attempts.start/n', text='speech.toText/text', heard='speech.toText/text')), ('attempts.turn', dict(id='attempts.start/id', turnId='made', n='attempts.turn/n', body='typed')), conf(), ('attempts.finish', dict(id='attempts.start/id')), ('debrief.get', dict(id='attempts.start/id')), ('debrief.selfRate', dict(id='attempts.start/id', answer='typed')), ('debrief.disagree', dict(id='made', about='debrief.get/points', note='typed')), ('attempts.branch', dict(id='made', turn='debrief.get/turn')), ('attempts.replay', dict(id='attempts.start/id')))
journey('7 phone dies, continue on laptop', ('auth.signIn', dict(login='typed', secret='typed')), ('attempts.list', dict(status='made')), ('attempts.get', dict(id='attempts.list/id')), ('attempts.move', dict(id='attempts.list/id', secret='typed', reason='typed')), ('attempts.turn', dict(id='attempts.move/id', turnId='made', n='attempts.move/n', text='typed')))
journey('8 trainer reviews', ('review.queue', dict(show='made', traineeId='typed')), ('review.get', dict(id='review.queue/attemptId')), ('signals.get', dict(id='review.queue/attemptId')), conf(), ('review.override', dict(id='made', criterionId='review.get/criteria', result='typed', reason='typed', evidence='review.get/turnId')), conf(), ('review.complete', dict(id='review.queue/attemptId', strengths='typed')))
journey('9 manager opens evidence to an assessor', ('assignments.list', {}), ('assignments.progress', dict(id='assignments.list/id')), ('people.list', dict(role='made')), conf(), ('grants.create', dict(id='made', assessorId='people.list/id', attemptIds='assignments.progress/attemptIds', until='typed')), ('grants.mine', {}), ('review.get', dict(id='grants.mine/attemptId')))
journey('10 trainee shares strengths, supervisor asks for a refresher', ('me.shares', {}), conf(), ('me.share', dict(id='made', supervisorId='me.shares/canShareWith', until='typed')), ('shared.list', {}), ('strengths.get', dict(id='shared.list/id')), ('refreshers.request', dict(id='shared.list/id', topic='typed', note='typed')))
journey('11 guest from the landing page', ('auth.guest', {}), ('attempts.start', dict(id='made', kind='made', scenarioId='auth.guest/demoScenarioId', language='typed')), ('attempts.turn', dict(id='attempts.start/id', turnId='made', n='attempts.start/n', text='typed')), ('me.switch', dict(role='typed')), ('review.queue', dict(show='made')), ('review.get', dict(id='review.queue/attemptId')))
journey('12 Copilot assigns a scenario', ('copilot.start', dict(id='made', request='typed', speed='typed', page='made', controls='made')), ('copilot.step', dict(id='made', n='copilot.start/n', controls='made')), ('copilot.stop', dict(id='made', by='made')))
print(f'12 journeys, {steps} steps, {len(route)} routes read, {len(shape)} shapes read'); print('\n'.join(problems) or 'every value has a source')
