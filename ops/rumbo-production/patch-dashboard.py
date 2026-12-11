#!/usr/bin/env python3
from pathlib import Path
import sys,shutil
base,source=map(Path,sys.argv[1:3])
p=base/"index.html"
s=p.read_text()
assert "rumbo-dashboard.js" not in s and "rumbo-dashboard.css" not in s
assert s.count("</head>")==1
for f in ("asistente.js","agenda-semanal.js","anytype-tasks.js","rutinas-hoy.js"):
 assert (base/f).is_file(),f
s=s.replace("</head>",'    <link rel="stylesheet" href="rumbo-dashboard.css?v=1">\n        <script defer src="rumbo-dashboard.js?v=1"></script>\n    </head>',1)
for f in ("rumbo-dashboard.js","rumbo-dashboard.css"):
 shutil.copyfile(source/f,base/f)
p.write_text(s)
print("MI DIA PERSONALIZABLE: instalado")
