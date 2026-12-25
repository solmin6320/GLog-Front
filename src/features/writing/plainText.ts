/**
 * [글 복사]가 복사하는 보통 글자 (흐름문구 43-14 ⑤). 덩어리 사이는 빈 줄 하나, 항목 이름과 내용 사이는 줄바꿈 하나.
 * 빈 칸은 이름째 빼고 앞뒤 빈 칸 글자만 뗀다. 길어도 자르지 않는다. 글 종류 · 팀 · 상단 고정은 넣지 않는다.
 */
import { trimBlank } from '@/shared/lib/validators';

const join = (blocks: string[]) => blocks.filter(Boolean).join('\n\n');

/** 제목 → 항목마다 이름과 내용(화면 차례) → 태그 한 줄 */
export function postPlainText({ title, sections, tags }: { title: string; sections: { label: string; body: string | undefined }[]; tags: string[] }): string {
  return join([
    trimBlank(title),
    ...sections.map(({ label, body }) => {
      const text = trimBlank(body);
      return text && `${label}\n${text}`;
    }),
    tags.map((t) => `#${t}`).join(' '),
  ]);
}

export const noticePlainText = ({ title, content }: { title: string; content: string }): string => join([trimBlank(title), trimBlank(content)]);
