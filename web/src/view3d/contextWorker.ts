// Makes one graphics context and is done; see `warmGraphics`.
new OffscreenCanvas(1, 1).getContext('webgl2');
postMessage(null);
