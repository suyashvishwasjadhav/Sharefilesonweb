/**
 * Middle-truncates long filenames preserving extension
 * E.g., "my_very_long_recording_session_final_v2.mp4" (max 24) -> "my_very_lon..._v2.mp4"
 */
export function formatFilename(filename: string, maxLength = 28): string {
  if (!filename || filename.length <= maxLength) {
    return filename;
  }

  const lastDot = filename.lastIndexOf('.');
  const ext = lastDot !== -1 && lastDot > 0 ? filename.slice(lastDot) : '';
  const nameWithoutExt = ext ? filename.slice(0, lastDot) : filename;

  const charsForName = maxLength - ext.length - 3; // 3 chars for "..."
  if (charsForName <= 4) {
    return `${filename.slice(0, maxLength - 3)}...`;
  }

  const frontChars = Math.ceil(charsForName / 2);
  const backChars = Math.floor(charsForName / 2);

  return `${nameWithoutExt.slice(0, frontChars)}...${nameWithoutExt.slice(-backChars)}${ext}`;
}
