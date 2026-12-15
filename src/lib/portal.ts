import { createContext, type RefObject } from 'react';

/**
 * Dónde montan su panel flotante las listas y los popovers de shadcn/ui. Por defecto, en <body>.
 * Dentro del formulario hay que montarlos en el propio <dialog>: un diálogo modal nativo deja
 * inerte y tapado todo lo que queda fuera de él.
 */
export const PortalContainer = createContext<RefObject<HTMLElement | null> | undefined>(undefined);
