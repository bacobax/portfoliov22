export type FilmShell = {
  /** i: way in (0-1), o: way out (0-1), p: position in the film (0-1) */
  read(): { i: number; o: number; p: number };
  /** set to true to cut straight to the current position instead of gliding there */
  jump: boolean;
};

export function createFilm(
  root: HTMLElement,
  options: {
    shell: FilmShell;
    signal: AbortSignal;
    onReady?: () => void;
    onLost?: () => void;
    onEdge?: (x: number) => void;
  },
): Promise<void>;
