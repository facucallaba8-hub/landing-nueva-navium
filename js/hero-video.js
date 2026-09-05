(() => {
  const video = document.querySelector("[data-hero-video]");
  const button = document.querySelector("[data-hero-motion-toggle]");
  if (!video) return; // El boton de pausa es opcional.

  const hero = video.closest(".hero");
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Debajo de este ancho no se descarga el video: queda el poster del hero.
  const wideEnough = window.matchMedia("(min-width: 781px)");

  let loaded = false;
  let paused = preference.matches;
  let visible = true;

  const shouldPlay = () => loaded && visible && !document.hidden && !paused && !preference.matches;

  const sync = () => {
    if (button) {
      button.hidden = !loaded || preference.matches;
      button.textContent = paused ? "Reproducir animación" : "Pausar animación";
    }
    if (shouldPlay()) video.play().catch(() => { /* autoplay bloqueado: queda el poster */ });
    else video.pause();
  };

  const load = () => {
    if (loaded || !wideEnough.matches || preference.matches) return;
    video.src = video.dataset.src;
    loaded = true;
    video.classList.add("is-ready");
    sync();
  };

  const unload = () => {
    if (!loaded) return;
    video.pause();
    video.removeAttribute("src");
    video.load();
    loaded = false;
    video.classList.remove("is-ready");
    sync();
  };

  video.addEventListener("error", unload);
  button?.addEventListener("click", () => { paused = !paused; sync(); });
  document.addEventListener("visibilitychange", sync);
  preference.addEventListener("change", () => {
    paused = preference.matches;
    if (preference.matches) unload(); else load();
  });
  wideEnough.addEventListener("change", () => { wideEnough.matches ? load() : unload(); });

  // Pausar cuando el hero sale de pantalla, para no gastar bateria de fondo.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(hero);
  }

  load();
})();
