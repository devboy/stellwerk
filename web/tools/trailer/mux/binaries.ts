/** The ffmpeg and ffprobe every part runs: the ones FFMPEG and FFPROBE name, else those on the path. */
export const FFMPEG = process.env.FFMPEG || 'ffmpeg',
  FFPROBE = process.env.FFPROBE || 'ffprobe';
