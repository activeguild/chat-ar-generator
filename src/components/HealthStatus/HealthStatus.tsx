'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchHealth } from '../../lib/api/health';
import type { HealthResponse } from '../../lib/health';
import { Button } from '../Button/Button';
import styles from './HealthStatus.module.scss';

type State =
  | { phase: 'loading' }
  | { phase: 'loaded'; health: HealthResponse }
  | { phase: 'failed' };

export function HealthStatus() {
  const [state, setState] = useState<State>({ phase: 'loading' });
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ phase: 'loading' });
    try {
      const health = await fetchHealth(controller.signal);
      setState({ phase: 'loaded', health });
    } catch (error) {
      // 中断は新しい読み込み・アンマウントによるもので、表示を上書きしてはいけない
      if (controller.signal.aborted) return;
      console.error(error);
      setState({ phase: 'failed' });
    }
  }, []);

  useEffect(() => {
    void load();
    return () => controllerRef.current?.abort();
  }, [load]);

  return (
    <>
      {state.phase === 'loading' && <p className={styles.message}>読み込み中…</p>}
      {state.phase === 'failed' && (
        <p className={styles.error} role="alert">
          状態を取得できませんでした
        </p>
      )}
      {state.phase === 'loaded' && (
        <dl className={styles.list}>
          <div className={styles.item}>
            <dt className={styles.label}>環境</dt>
            <dd className={styles.value}>{state.health.environment}</dd>
          </div>
          <div className={styles.item}>
            <dt className={styles.label}>バージョン</dt>
            <dd className={styles.value}>{state.health.version}</dd>
          </div>
        </dl>
      )}
      <Button onClick={() => void load()} disabled={state.phase === 'loading'}>
        再読み込み
      </Button>
    </>
  );
}
