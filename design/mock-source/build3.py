import json
P='../ui-mock.html'
rd=lambda f:open(f,encoding='utf8').read()
j=json.load(open('plan2.json')); d=lambda x:json.dumps(x,separators=(',',':'))
js=rd('app.js').replace('__COMP__',rd('comp.js')).replace('__GL__',rd('gl.js')).replace('__SEL__',d(j['sel'])).replace('__DATA__',d(j['data']))
t=rd('head.html').replace('__PLAN__',j['plan'])+'<script>\n'+js+'</script>\n</body>\n</html>\n'
open(P,'w',encoding='utf8',newline='\n').write(t); print(len(t.encode()))
