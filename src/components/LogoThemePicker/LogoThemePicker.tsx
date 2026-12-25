import { useEffect, useState } from 'react';
import type { ArConfig } from '../../lib/ar/config';
import { logoThemes, paintedWhite } from '../../lib/ar360/logoThemes';
import type { ImageColors } from '../../lib/images/imageColors';
import { readImageColors } from '../../lib/images/readImageColors';
import { LpThemeList } from '../LpThemePicker/LpThemePicker';
import styles from './LogoThemePicker.module.scss';

type Props = {
  config: ArConfig;
  /** LP のロゴの画像の URL */
  logo: string;
  onChange: (config: ArConfig) => void;
};

const TIMEOUT_MS = 15_000;

async function readLogo(logo: string, signal: AbortSignal): Promise<ImageColors | null> {
  const response = await fetch(logo, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`ロゴを読めません: ${logo}（${response.status}）`);
  return readImageColors(await response.blob());
}

/** ロゴの主な色。読み取っている間は undefined、読み取れなければ null */
function useLogoColors(logo: string): ImageColors | null | undefined {
  const [read, setRead] = useState<{ logo: string; colors: ImageColors | null } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    void readLogo(logo, abort.signal)
      .catch((error: unknown) => {
        if (!abort.signal.aborted) console.error(error);
        return null;
      })
      .then((colors) => {
        if (!abort.signal.aborted) setRead({ logo, colors });
      });
    return () => abort.abort();
  }, [logo]);
  return read?.logo === logo ? read.colors : undefined;
}

/** LP に入れたロゴの色から作った配色を選ぶ（docs/specs/editor-logo-colors.md） */
export function LogoThemePicker({ config, logo, onChange }: Props) {
  const colors = useLogoColors(logo);
  const themes = colors ? logoThemes(colors, config.lp) : [];
  return (
    <div className={styles.picker}>
      <div className={styles.themes}>
        {themes !== null && themes.length > 0 && (
          <LpThemeList themes={themes} config={config} onChange={onChange} />
        )}
        <p className={styles.note} role="status">
          {note(colors, themes)}
        </p>
      </div>
    </div>
  );
}

function note(colors: ImageColors | null | undefined, themes: unknown[] | null): string {
  if (colors === undefined) return 'ロゴの色を読み取っています';
  if (colors === null) return 'ロゴの色を読み取れませんでした';
  if (themes === null) {
    return 'このロゴは白・黒・灰色だけなので、色を合わせられません。下の「見た目のセット」から選んでください';
  }
  if (themes.length === 0) {
    return 'このロゴの色では、読みやすい組み合わせを作れません。下の「見た目のセット」から選んでください';
  }
  if (paintedWhite(colors.edge)) return 'ロゴの背景を透明にすると、色の付いた背景も選べます';
  return '';
}
