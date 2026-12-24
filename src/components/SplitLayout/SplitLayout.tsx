'use client';

import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  type ChatLayout,
  clampChatWidth,
  DEFAULT_CHAT_LAYOUT,
  loadChatLayout,
  MIN_CHAT_WIDTH,
  MIN_PREVIEW_WIDTH,
  saveChatLayout,
} from '../../lib/ui/chatLayout';
import { Button } from '../Button/Button';
import styles from './SplitLayout.module.scss';

type Props = {
  /** 受け取ったボタン（チャットをたたむ）をチャットの見出しの横に置く */
  chat: (collapseButton: ReactNode) => ReactNode;
  preview: ReactNode;
  /** 増えるたびに、たたんでいるチャットを開く（中に見せるものができたとき） */
  reveal?: number;
};

const KEY_STEP = 16;

const storage = () => window.localStorage;

export function SplitLayout({ chat, preview, reveal = 0 }: Props) {
  const [layout, setLayout] = useState<ChatLayout>(DEFAULT_CHAT_LAYOUT);
  const [loaded, setLoaded] = useState(false);
  const [measured, setMeasured] = useState({ chat: 0, available: 0 });
  const chatRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
    available: number;
  } | null>(null);
  // 開き直したときの初期状態ではフォーカスを動かさない（押したときだけ動かす）
  const toggled = useRef(false);

  const measure = useCallback(() => {
    // 両方の枠は常に描画しているので、描画の後に呼ばれる measure では必ずある
    const chatWidth = (chatRef.current as HTMLDivElement).getBoundingClientRect().width;
    const previewWidth = (previewRef.current as HTMLDivElement).getBoundingClientRect().width;
    const next = { chat: chatWidth, available: chatWidth + previewWidth };
    setMeasured(next);
    return next;
  }, []);

  // 保存先はブラウザにしか無いので、サーバーでの描画と食い違わないよう読み込みは描画の後に行う
  useEffect(() => {
    setLayout(loadChatLayout(storage));
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) saveChatLayout(storage, layout);
  }, [loaded, layout]);

  // たたむ・開く・ドラッグ・画面の幅の変化のどれでも枠の幅が変わるので、枠そのものを見張る
  useEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(chatRef.current as HTMLDivElement);
    observer.observe(previewRef.current as HTMLDivElement);
    return () => observer.disconnect();
  }, [measure]);

  useEffect(() => {
    if (reveal === 0) return;
    // ボタンで開いたのではないので、「チャットをたたむ」にフォーカスを移さない（続けて Enter を押すと、またたたまれる）
    toggled.current = false;
    setLayout((current) => ({ ...current, collapsed: false }));
  }, [reveal]);

  useEffect(() => {
    if (!toggled.current) return;
    (layout.collapsed ? openRef : collapseRef).current?.focus();
  }, [layout.collapsed]);

  const setCollapsed = (collapsed: boolean) => {
    toggled.current = true;
    setLayout((current) => ({ ...current, collapsed }));
  };

  const setWidth = (width: number, available: number) => {
    setLayout((current) => ({ ...current, chatWidth: clampChatWidth(width, available) }));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const { chat: startWidth, available } = measure();
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth, available };
    // ドラッグ中にプレビューの iframe の上へ出ても、境目がポインターを受け取り続けるようにする
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (current === null) return;
    setWidth(current.startWidth + event.clientX - current.startX, current.available);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current === null) return;
    drag.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (direction === undefined) return;
    event.preventDefault();
    const { chat: width, available } = measure();
    setWidth(width + direction * KEY_STEP, available);
  };

  const classNames = [
    styles.screen,
    layout.collapsed ? styles.collapsed : '',
    !layout.collapsed && layout.chatWidth !== null ? styles.resized : '',
  ]
    .filter(Boolean)
    .join(' ');
  const style =
    layout.chatWidth === null
      ? undefined
      : ({ '--chat-width': `${layout.chatWidth}px` } as CSSProperties);

  return (
    <div className={classNames} style={style}>
      {layout.collapsed && (
        <div className={styles.strip}>
          <button
            ref={openRef}
            type="button"
            className={styles.open}
            aria-label="チャットを開く"
            title="チャットを開く"
            onClick={() => setCollapsed(false)}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24">
              <path
                d="M4 5h16v11H9l-5 4z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      )}
      <div ref={chatRef} className={styles.chatPane} data-pane="chat" hidden={layout.collapsed}>
        {chat(
          <Button
            ref={collapseRef}
            variant="secondary"
            className={styles.collapse}
            onClick={() => setCollapsed(true)}
          >
            チャットをたたむ
          </Button>,
        )}
      </div>
      {!layout.collapsed && (
        // biome-ignore lint/a11y/useSemanticElements: 幅を変える境目（WAI-ARIA の Window Splitter）は、フォーカスでき値を持つ separator で表す。hr は操作できない
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="チャットとプレビューの境目"
          aria-valuemin={MIN_CHAT_WIDTH}
          aria-valuemax={Math.max(
            MIN_CHAT_WIDTH,
            Math.round(measured.available - MIN_PREVIEW_WIDTH),
          )}
          aria-valuenow={
            layout.chatWidth === null
              ? Math.round(measured.chat)
              : clampChatWidth(layout.chatWidth, measured.available)
          }
          tabIndex={0}
          className={styles.divider}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
        />
      )}
      <div ref={previewRef} className={styles.previewPane} data-pane="preview">
        {preview}
      </div>
    </div>
  );
}
