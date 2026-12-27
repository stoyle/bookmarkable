// SSR inline error handlers are blocked by the application's CSP.
export function onImageError(failed: () => void) {
  return (image: HTMLImageElement) => {
    image.addEventListener("error", failed);
    if (image.complete && !image.naturalWidth) failed();
    return () => image.removeEventListener("error", failed);
  };
}

export function hideBrokenImage(image: HTMLImageElement) {
  return onImageError(() => {
    image.hidden = true;
  })(image);
}
