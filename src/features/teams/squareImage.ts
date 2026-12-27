/**
 * 올릴 팀 이미지 만들기 — 가운데를 네모로 잘라 512 × 512 png나 jpg로 바꾼다 (흐름문구 47-3, 시각규격 32절 4항).
 * - 휴대폰 사진의 방향은 createImageBitmap이 기본으로 바로잡는다. 움직이는 그림은 첫 장면만 남는다.
 *   <img>로 열지 않는 까닭: 뒤가 잘린 파일을 반만 그린 채 받아들인다(Chrome에서 확인).
 * - 투명한 곳은 흰색이다. 채우지 않으면 jpg에서 검게 나온다.
 * - 열지 못하는 파일(깨짐 · 빈 파일 · 브라우저가 감당하지 못하는 크기)은 TEAM_IMAGE_UNREADABLE로 끝난다.
 */
import { appError } from '@/shared/api';

/** 고를 수 있는 형식. 서버는 png · jpg만 받으므로 webp는 바꿔 올린다 */
const PICKABLE = ['image/png', 'image/jpeg', 'image/webp'];
export const TEAM_IMAGE_ACCEPT = PICKABLE.join(',');
export const isPickableImage = (file: File): boolean => PICKABLE.includes(file.type);

const SIZE = 512;
/** 서버가 받는 크기 (team-image.graphqls createTeamImageUpload) */
const MAX_BYTES = 1024 * 1024;

const unreadable = () => appError('TEAM_IMAGE_UNREADABLE');

const encode = (canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg') =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(unreadable())), type, 0.9));

/** 미리 보기 주소. 512 × 512라 작고, blob: 주소와 달리 되돌려 주지 않아도 된다. CSP img-src의 data:를 쓴다 */
export const toPreviewUrl = (image: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(unreadable());
    reader.readAsDataURL(image);
  });

export async function toSquareImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw unreadable();
  });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const g = canvas.getContext('2d');
    if (!g) throw unreadable();
    g.fillStyle = '#fff';
    g.fillRect(0, 0, SIZE, SIZE);
    g.imageSmoothingQuality = 'high';
    const side = Math.min(bitmap.width, bitmap.height);
    g.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    const image = await encode(canvas, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
    return image.size > MAX_BYTES ? await encode(canvas, 'image/jpeg') : image;
  } finally {
    // 큰 사진은 푼 그림이 수백 MB다
    bitmap.close();
  }
}
