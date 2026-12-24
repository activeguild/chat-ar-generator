/** 落とした・貼り付けたものの中のファイルと、フォルダが入っているか */
export function transferFiles(data: DataTransfer): { files: File[]; folder: boolean } {
  return {
    files: [...data.files],
    folder: [...data.items].some((item) => item.webkitGetAsEntry()?.isDirectory),
  };
}
