import { cardPurpose } from '../ar360/images';
import type { Question } from '../projects/types';
import { clientUploadError } from '../projects/uploadCheck';

export const DROP_MESSAGES = {
  many: 'ファイルは 1 つずつ送ってください',
  folder: 'フォルダは送れません。画像を送ってください',
  pasteImageOnly:
    '貼り付けて送れるのは画像だけです。ほかのファイルは、画面に落とすか、ボタンから選んでください',
} as const;

/** 画像か。OS に HEIC の登録が無いと種類が空で届くので、そのときだけ名前で見る */
function isImage(file: { type: string; name: string }): boolean {
  return file.type.startsWith('image/') || (file.type === '' && /\.hei[cf]$/i.test(file.name));
}

/**
 * 落とした・貼り付けたファイルを、どのカードから送るか。null なら「画像を添付」と同じに送る。
 * 動画・声を頼まれているときの画像は、カードでは断られるので「画像を添付」にまわす
 */
export function sendTarget(
  file: { type: string; name: string },
  pending: Question | null,
): Question | null {
  if (!pending?.image) return null;
  const purpose = cardPurpose(pending);
  const media = purpose === 'video' || purpose === 'audio';
  return media && isImage(file) ? null : pending;
}

/** 落としたファイルを送れない理由。送ってよければ null */
export function sendProblem(files: File[], folder: boolean, pending: Question | null) {
  if (files.length > 1) return DROP_MESSAGES.many;
  if (folder) return DROP_MESSAGES.folder;
  const [file] = files as [File];
  const card = sendTarget(file, pending);
  return clientUploadError(file, card === null ? 'background' : cardPurpose(card));
}

/** 貼り付けたファイルを送れない理由。送る前に見せて確かめるので、見せられる画像だけを受ける */
export function pasteProblem(files: File[], folder: boolean, pending: Question | null) {
  const single = files.length === 1 && !folder;
  if (single && !files.every(isImage)) return DROP_MESSAGES.pasteImageOnly;
  return sendProblem(files, folder, pending);
}
