# The Transition Atlas — website

Scroll-driven 3D companion site for the research project
*An Open Sensitivity Atlas of Envelope-e^N Transition Prediction for
Natural-Laminar-Flow Airfoils* (A. Pathak, 2026).

Everything in the 3D scenes is real project data: the NASA NLF(1)-0416
section geometry, the laminar-to-turbulent streamline story, the
(Re, Ncrit) sensitivity surface, the Orr–Sommerfeld N-factor curves, and
the transition brackets digitized from NASA TP-1861 (1981).

- `index.html` — scroll narrative (Three.js, no build step, CDN import map)
- `paper.html` — full paper rendered in-browser (pdf.js) + PDF download
- `assets/data/` — JSON exports baked from the research pipeline
- Deployed on Vercel; static, zero server code.

Debug/deep-link: append `?scene=story|atlas|nfactor|validation` to pin a scene.
