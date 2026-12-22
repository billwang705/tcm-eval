import { toPng } from 'html-to-image';

export async function exportElementAsPng(
  element: HTMLElement | null,
  filename: string,
  backgroundColor?: string
): Promise<void> {
  if (!element) return;

  const dataUrl = await toPng(element, {
    cacheBust: true,
    pixelRatio: 2.5,
    backgroundColor: backgroundColor ?? '#f4ead6',
    filter: (node) => {
      if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
        return false;
      }
      return true;
    },
  });

  const link = document.createElement('a');
  link.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  link.href = dataUrl;
  link.click();
}
