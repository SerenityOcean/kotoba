"""Ephemeral loopback data for FixtureTests. No backend or account required."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from urllib.parse import urlsplit

now = '2026-12-20T04:00:00Z'
sheet = dict(id=7, title='JLPT N2 2026年7月 読解', questionCount=1,
             gradedCount=1, createdAt=now, attemptCount=0, answeredCount=0, markCounts={})
question = dict(number=1, stem='この人は何を借りたいですか。', extra=[],
                choices=['本[ほん]', '自転車[じてんしゃ]', '時計[とけい]', '傘[かさ]'], answer=1)
passage = dict(label='本文', blocks=[dict(kind='text', text='図書館[としょかん]で本[ほん]を借[か]りたいです。')], questions=[question])
content = dict(preface=[], sections=[dict(label='問題１',name='読解',passages=[passage])])
exam = dict(sheet, content=content, attempts=[], marks={}, explanations={}, highlights={})
stats = dict(totalCards=0,dueToday=0,reviewedToday=0,dueReviews=0,newToday=0,newWaiting=0,learnedToday=0,dailyNewLimit=10)
cards = []
routes = {
    'auth/features':dict(email=True,github=False,demo=False),
    'activity':[dict(date='2026-12-19',reviews=31,learned=10,articles=2)],
    'dict/summary':dict(words=30,withChinese=30), 'dict/search':[],
    'stats':stats,'decks':[], 'cards':cards,'cards/due':cards,
    'folders':dict(folders=[],total=0,unfiled=0),
    'goal':dict(title='N2 合格',targetDate='2027-07-04',startedAt=now),
    'exams':[sheet],'exams/7':exam,
}

class Handler(BaseHTTPRequestHandler):
    def reply(self,data,status=200,content='application/json'):
        self.send_response(status)
        self.send_header('Content-Type',content+'; charset=utf-8')
        self.send_header('Set-Cookie','XSRF-TOKEN=fixture; Path=/')
        self.end_headers()
        self.wfile.write(data if isinstance(data,bytes) else json.dumps(data).encode())

    def do_GET(self):
        key=urlsplit(self.path).path.removeprefix('/api/')
        if key=='auth/me' and key not in routes:
            return self.reply(dict(message='请登录'),401)
        self.reply(routes[key]) if key in routes else self.reply({'message':key},404)

    def do_POST(self):
        key=urlsplit(self.path).path.removeprefix('/api/')
        data=json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))) or '{}')
        if self.headers.get('X-XSRF-TOKEN')!='fixture':
            return self.reply(dict(message='缺少 CSRF 头'),403)
        if key=='auth/login' and data==dict(username='fixture',password='localtest'):
            routes['auth/me']=dict(id=910001,username='fixture',demo=False)
            return self.reply(routes['auth/me'])
        if key=='cards' and data.get('front')=='諦める' and data.get('back','').startswith('あきらめる'):
            cards[:]=[dict(data,id=17,deckId=1,reading='あきらめる',readingMissing=False,
                       wordAudio=False,sentenceAudio=False,dueAt=now,intervalDays=0,
                       repetitions=0,easeFactor=2.5,lapses=0,createdAt=now)]
            stats.update(totalCards=1,dueToday=1,newToday=1)
            return self.reply(cards[0])
        if key=='cards/17/review' and data.get('rating')=='GOOD':
            stats.update(dueToday=0,newToday=0,reviewedToday=1)
            return self.reply(cards[0])
        if key=='exams/7/progress' and data.get('base')==(exam.get('progress') or {}).get('updatedAt'):
            exam['progress']=dict(data,updatedAt=now)
            return self.reply(exam['progress'])
        if key=='exams/7/attempts' and data.get('answers')=={'1':1}:
            return self.reply(dict(data,id=13,correct=1,graded=1,submittedAt=now))
        if key=='dict/translate':
            final=dict(ja='本を借りたいです。', annotated='本[ほん]を借[か]りたいです。',words=[dict(surface='借り',baseForm='借りる')])
            return self.reply(('event:delta\ndata:"本を"\n\nevent:done\ndata:'+json.dumps(final)+'\n\n').encode(),content='text/event-stream')
        self.reply(dict(message='请求与接口约定不符'),400)
    do_PUT=do_POST

if __name__=='__main__':
    ThreadingHTTPServer(('127.0.0.1',8080),Handler).serve_forever()
