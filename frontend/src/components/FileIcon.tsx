import { getFileIconSrc } from '../lib/sdIcons';
import { useIsDarkTheme } from '../lib/theme';
import type { FileKind } from '../lib/types';

interface FileIconProps {
  kind: FileKind;
  extension?: string;
  size?: number;
  className?: string;
  colorFilter?: string;
}

export function FileIcon({ kind, extension, size = 20, className = '', colorFilter }: FileIconProps) {
  const dark = useIsDarkTheme();
  const src = getFileIconSrc(kind, extension, dark);
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className={`shrink-0 object-contain select-none ${className}`}
      style={{
        width: size,
        height: size,
        ...(kind === 'folder' && colorFilter ? { filter: colorFilter } : {}),
      }}
    />
  );
}
