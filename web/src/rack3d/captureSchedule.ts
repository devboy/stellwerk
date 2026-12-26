/**
 * When the reflections of the room are captured: once for each room there is, and never before the shaders that draw it
 * are compiled. A room that was rebuilt is compiled first and captured on a later picture.
 */
export type CaptureSchedule = {
  /** The same room looks different now, such as when its textures have arrived. */
  invalidate(): void;
  /** Whether the room that goes by this key is to be captured for this picture. To be asked while it stands still. */
  due(room: string): boolean;
};

export function createCaptureSchedule(compile: () => Promise<unknown>, onCompiled: () => void): CaptureSchedule {
  let captured: string | null = null,
    compiling: string | null = null,
    compiled: string | null = null,
    /** The first picture is shown only once everything is compiled, so its capture need not wait. */
    first = true;
  return {
    invalidate() {
      captured = compiling = compiled = null;
    },
    due(room) {
      if (room === captured) return false;
      if (first || compiled === room) {
        first = false;
        captured = room;
        return true;
      }
      if (compiling !== room) {
        compiling = room;
        void compile().then(() => {
          if (compiling !== room) return;
          compiled = room;
          onCompiled();
        });
      }
      return false;
    },
  };
}
