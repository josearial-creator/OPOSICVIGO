#!/usr/bin/env python3
"""Install standalone appearance files without replacing existing app modules."""
from pathlib import Path
import sys, shutil
base,source=map(Path,sys.argv[1:3])
p=base/"index.html"
s=p.read_text()
assert "rumbo-appearance.js" not in s and "rumbo-appearance.css" not in s
assert s.count("</head>")==1 and s.count('<div class="rumbo-settings-body">')==1
# Early boot prevents a flash of the wrong theme; CSS loaded after all existing styles.
assert s.count('<link rel="stylesheet" href="styles.css">')==1
s=s.replace('<link rel="stylesheet" href="styles.css">','<script src="rumbo-appearance.js?v=1"></script>\n        <link rel="stylesheet" href="styles.css">',1)
s=s.replace('</head>','    <link rel="stylesheet" href="rumbo-appearance.css?v=1">\n    </head>',1)
group="""<div class="rumbo-settings-body">
                <section class="rumbo-settings-group" aria-labelledby="rumbo-appearance-heading">
                    <h3 id="rumbo-appearance-heading">Apariencia</h3>
                    <fieldset id="rumbo-appearance-options" aria-labelledby="rumbo-appearance-heading">
                        <label class="rumbo-appearance-choice"><input type="radio" name="rumbo-appearance" value="light"><strong>Claro</strong><span class="rumbo-appearance-preview light" aria-hidden="true"></span></label>
                        <label class="rumbo-appearance-choice"><input type="radio" name="rumbo-appearance" value="dark"><strong>Oscuro</strong><span class="rumbo-appearance-preview dark" aria-hidden="true"></span></label>
                        <label class="rumbo-appearance-choice"><input type="radio" name="rumbo-appearance" value="system" checked><strong>Automático</strong><span class="rumbo-appearance-preview system" aria-hidden="true"></span></label>
                    </fieldset>
                    <p id="rumbo-appearance-status" class="rumbo-appearance-status" role="status" aria-live="polite">Automático sigue el tema del dispositivo. Puedes cambiarlo cuando quieras.</p>
                </section>"""
s=s.replace('<div class="rumbo-settings-body">',group,1)
p.write_text(s)
for name in ["rumbo-appearance.js","rumbo-appearance.css"]:
 shutil.copyfile(source/name,base/name)
print("APARIENCIA: claro, oscuro y automático")
