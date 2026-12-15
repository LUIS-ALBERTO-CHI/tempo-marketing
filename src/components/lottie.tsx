import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';

// El reproductor pesa más que el resto de la app, así que se descarga aparte y solo cuando hace falta.
// La versión «light» dibuja en SVG y no incluye expresiones, que estas animaciones no usan.
let player: Promise<typeof import('lottie-web/build/player/lottie_light')> | undefined;
export const loadLottie = () => (player ??= import('lottie-web/build/player/lottie_light'));

/**
 * Reproduce una animación Lottie (el JSON de src/assets/lottie). Es decorativa: no se anuncia a lectores de pantalla.
 * El tamaño lo da `className`; conviene fijarlo para que la página no salte mientras llega el reproductor.
 * Con «reducir movimiento» activado en el sistema se muestra quieta, en su último fotograma.
 */
export function Lottie({ data, loop = false, className }: { data: object; loop?: boolean; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let animation: AnimationItem | undefined;
    let cancelled = false;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    loadLottie().then(({ default: lottie }) => {
      if (cancelled || !box.current) return;
      animation = lottie.loadAnimation({
        container: box.current,
        renderer: 'svg',
        loop: loop && !still,
        autoplay: !still,
        // El reproductor modifica el objeto que recibe; la copia deja intacto el original para la siguiente vez.
        animationData: structuredClone(data),
      });
      if (still) animation.goToAndStop(animation.totalFrames - 1, true);
    });
    return () => {
      cancelled = true;
      animation?.destroy();
    };
  }, [data, loop]);

  return <span ref={box} className={className} aria-hidden="true" />;
}
