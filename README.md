# Picta — Real-Time Perceptual Color & Voice Companion

[![Live Demo](https://img.shields.io/badge/demo-picta.novu.works-0f172a?style=flat-square)](https://picta.novu.works)
![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![WebRTC](https://img.shields.io/badge/WebRTC-getUserMedia-333333?style=flat-square&logo=webrtc)
![Accessibility](https://img.shields.io/badge/a11y-Human--Centric%20Design-2563eb?style=flat-square)

> *"What if your phone's camera could translate the emotional warmth and exact nuance of any color into a friendly voice and tactile visual overlay?"*

**Live Interactive Prototype:** **[picta.novu.works](https://picta.novu.works)** · [Explore on Novu Works](https://novu.works/#picta)  
**Maker:** **Fabián Vélez Vicente** (`@eresfavolosx`)

---

## 🎨 The Concept
For more than 300 million people living with Color Vision Deficiency (Protanopia, Deuteranopia, and Tritanopia), everyday moments—like picking ripe fruit, matching clothes, reading a color-coded transit map, or admiring a painting—can carry quiet uncertainty. **Picta** asks: *how can we turn any browser into an immediate, joyful assistive lens that invites people to see, hear, and share the warmth of color in real time?*

---

## ⚙️ The Technology
Engineered as a zero-install Progressive Web App running entirely on client-side browser primitives and perceptual color mathematics:
- **60 FPS HTML5 WebRTC Stream:** Captures live camera frames (`navigator.mediaDevices.getUserMedia`) with hardware torch and multi-lens control.
- **Machado/Viénot 3×3 LMS Daltonization Shaders:** Transforms pixel buffers in real time inside a `requestAnimationFrame` loop—either simulating color blindness to build empathy among sighted friends or shifting indistinguishable wavelengths into high-contrast spectrums.
- **Euclidean RGB Delta-E Synthesis:** Samples a noise-filtered 5×5 center reticle to identify the exact human color name and emotional warmth profile.
- **Web Speech API Voice Synthesis:** Speaks color names and descriptions aloud (`window.speechSynthesis`) hands-free.

---

## 🌱 The Impact
- **Accessible Anywhere:** Turns any smartphone or laptop browser into a dignified, zero-cost assistive tool for **300M+ people worldwide**.
- **Shared Human Empathy:** Lets families, teachers, and designers step into the perceptual world of their color-blind loved ones with a single tap.

---

## 🚀 Quick Start (Open-Source Experiment)

```bash
git clone https://github.com/eresfavolosx/Picta.git
cd Picta
npx serve .
```

## Release checks

The standalone camera implementation is in `Assets/JS/script.js`. The portfolio demo in `novuworks/subdomains/picta` has its own introduction and release path. Check denial, recovery, camera changes and track cleanup in both copies.

The browser workflow runs `node --test tests/browser.cjs` with Playwright and Chromium. It intercepts external requests and uses local files.
