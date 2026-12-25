import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@apollo/client/react';
import { useBlocker, useNavigate } from 'react-router';
import { LEAVE_COPY } from '@/domain/writeHold';
import { postPlainText, useWriteGuard, useWriterContext, WriteGuardBox } from '@/features/writing';
import type { PostSectionKey, PostType } from '@/gql/graphql';
import { useClock } from '@/session';
import { useAction } from '@/shared/api';
import { paths, postTypeFromEnum, postTypeToEnum, type PostTypeParam } from '@/shared/lib/paths';
import { LIMITS, trimBlank, VALIDATION_MSG, validateTags, validateTitle } from '@/shared/lib/validators';
import {
  Button,
  Divider,
  InfoBox,
  LinkButton,
  Modal,
  PageTitle,
  Segmented,
  Select,
  TextArea,
  TextField,
  useConfirm,
} from '@/shared/ui';
import { dropPostLists, PostCreate, PostUpdate } from '../api';
import {
  isFilled,
  POST_TYPE_LABEL,
  REQUIRED_SECTIONS,
  SECTION_LABEL,
  SECTION_MAX,
  SECTION_PLACEHOLDER,
} from '../postText';
import { isSundayLate, useServerNow } from '../useServerNow';
import { TagInput } from './TagInput';
import s from './PostForm.module.css';

export type PostFormValues = {
  type: PostType;
  title: string;
  sections: Partial<Record<PostSectionKey, string>>;
  tags: string[];
  teamId: string;
};

type SectionErrors = Partial<Record<PostSectionKey, string>>;
type Errors = { title: string | null; tags: string | null; sections: SectionErrors };
const NO_ERRORS: Errors = { title: null, tags: null, sections: {} };

/**
 * 항목 길이 — 서버 `POST_*_TOO_LONG`과 같은 상한 · 같은 글자(흐름문구 21-3 ⑤, EX-BD04-03).
 * 붙여 넣은 글이 말없이 잘리지 않게 `maxLength`로 자르지 않고 누를 때 본다. 서버처럼 앞뒤 빈 칸 글자를 뺀 길이다.
 */
function sectionLengthErrors(v: PostFormValues): SectionErrors {
  const out: SectionErrors = {};
  for (const key of REQUIRED_SECTIONS[v.type]) {
    if (trimBlank(v.sections[key]).length > SECTION_MAX) out[key] = VALIDATION_MSG.tooLong(SECTION_LABEL[key], SECTION_MAX);
  }
  return out;
}

const TYPE_ITEMS: { value: PostTypeParam; label: string }[] = [
  { value: 'troubleshooting', label: POST_TYPE_LABEL.TROUBLESHOOTING },
  { value: 'devlog', label: POST_TYPE_LABEL.DEVLOG },
];

/** 이탈 확인 대상인가: 종류만 바꾼 것은 입력으로 치지 않는다 */
function sameContent(a: PostFormValues, b: PostFormValues): boolean {
  const keys = REQUIRED_SECTIONS[a.type];
  return (
    a.title === b.title &&
    a.teamId === b.teamId &&
    a.tags.join('\n') === b.tags.join('\n') &&
    keys.every((k) => (a.sections[k] ?? '') === (b.sections[k] ?? ''))
  );
}

/**
 * BD-04 글 작성 · 수정 폼 (화면설계서 5-1-7 · W-13). 임시저장은 없다(E-26) — 이탈 확인만 한다.
 * 쓰는 중에 로그인이 풀리거나 정지되면 화면에 남고 버튼 줄 위에 안내 상자를 보인다(흐름문구 43-14, useWriteGuard).
 * 제목만 진짜 필수. 필수 항목(문제 · 원인 · 해결 / 한 일 · 배운 점)은 기록글 인정용이라 비어도 ⑭ 확인 뒤 저장한다(E-24).
 */
export function PostForm({
  mode,
  postId,
  initial,
  teams,
  lockTeam = false,
  finalizedWeek = false,
}: {
  mode: 'new' | 'edit';
  postId?: string;
  initial: PostFormValues;
  teams: { value: string; label: string }[];
  /** 팀장이 남의 글을 고칠 때: ②⑨ 잠금 + 배너 */
  lockTeam?: boolean;
  /** E-28 — 판정이 끝난 주의 글 */
  finalizedWeek?: boolean;
}) {
  const uid = useId();
  const fieldId = (name: string) => `${uid}-${name}`;
  const navigate = useNavigate();
  const confirm = useConfirm();
  const clock = useClock();
  const serverNow = useServerNow(clock.now);

  const [start] = useState(initial);
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors>(NO_ERRORS);
  const [postGone, setPostGone] = useState(false);
  const set = <K extends keyof PostFormValues>(key: K, v: PostFormValues[K]) => setValues((x) => ({ ...x, [key]: v }));
  // 서버 답이 올 때의 칸 값 — useAction은 누른 순간의 onError를 쓰므로, 답을 기다리는 동안 고친 값은 여기서 읽는다(21-4)
  const latestValues = useRef(values);
  useEffect(() => {
    latestValues.current = values;
  });

  const required = REQUIRED_SECTIONS[values.type];
  // 진행 카운터는 별표(*) 칸 수와 같게 센다: 제목 + 글 종류별 항목
  const requiredCount = required.length + 1;
  const filled = (isFilled(values.title) ? 1 : 0) + required.filter((k) => isFilled(values.sections[k])).length;
  const dirty = !sameContent(values, start);

  /* ---------- 이탈 확인 (E-26) ---------- */
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if ((nextLocation.state as { saved?: boolean } | null)?.saved) return false;
    return dirty && currentLocation.pathname !== nextLocation.pathname;
  });
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  /* ---------- 저장 ---------- */
  const context = useWriterContext();
  const [createPost] = useMutation(PostCreate);
  const [updatePost] = useMutation(PostUpdate);
  const save = useAction(
    async (v: PostFormValues): Promise<string | undefined> => {
      const keys = REQUIRED_SECTIONS[v.type];
      const common = {
        title: trimBlank(v.title),
        sections: keys.map((key) => ({ key, body: isFilled(v.sections[key]) ? trimBlank(v.sections[key]) : null })),
        tags: v.tags,
        teamId: v.teamId || null,
      };
      if (mode === 'new') {
        const r = await createPost({ variables: { input: { type: v.type, ...common } }, update: dropPostLists, context });
        return r.data?.createPost.id;
      }
      const r = await updatePost({ variables: { id: postId ?? '', input: common }, update: dropPostLists, context });
      return r.data?.updatePost.id;
    },
    {
      success: mode === 'new' ? '등록했어요.' : '수정했어요.',
      // 빈도 제한은 입력 오류가 아니다 — 칸 검사로 가지 않고 안내 토스트, 값 · 화면 그대로(흐름문구 35-2)
      rateLimit: mode === 'new' ? 'createPost' : 'updatePost',
      onError: (e) => {
        if (e.code === 'POST_DELETED') {
          setPostGone(true); // EX-BD04-02
          return true;
        }
        // 서버가 입력을 거절함(필드 없음) — 화면 검사를 다시 돌려 걸리는 칸이 있으면 그 칸에, 없으면 기본 토스트(21-4)
        if (e.code === 'VALIDATION_FAILED') return showFirstError(checkAll(latestValues.current));
        return false;
      },
    },
  );

  const text = postPlainText({
    title: values.title,
    sections: required.map((k) => ({ label: SECTION_LABEL[k], body: values.sections[k] })),
    tags: values.tags,
  });
  const guard = useWriteGuard({ text, written: dirty && text !== '', saving: save.pending });

  const focus = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus(), 0);

  /** 막는 검사 순서: 제목 → 항목 길이 → 태그 (21-3 ⑤). 덜 채움 확인창은 이 뒤다 */
  const checkAll = (v: PostFormValues): Errors => ({
    title: validateTitle(v.title),
    sections: sectionLengthErrors(v),
    tags: errors.tags ?? validateTags(v.tags),
  });
  /** 걸린 칸 안내를 보이고 첫 칸으로 커서를 옮긴다. 걸린 칸이 없으면 false */
  const showFirstError = (next: Errors): boolean => {
    setErrors(next);
    const section = REQUIRED_SECTIONS[latestValues.current.type].find((k) => next.sections[k]);
    const target = next.title ? 'title' : section ? `section-${section}` : next.tags ? 'tags' : null;
    if (target) focus(fieldId(target));
    return target !== null;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (guard.intercept() || save.pending) return;
    if (showFirstError(checkAll(values))) return;

    const missing = required.find((k) => !isFilled(values.sections[k]));
    if (missing) {
      const go = await confirm({
        title: '아직 다 안 채웠어요',
        body: '이대로 올리면 인증에 포함되지 않아요.',
        confirmLabel: '그대로 올리기',
        cancelLabel: '더 쓰기',
        tone: 'primary',
      });
      if (guard.intercept()) return; // 확인창을 열어 둔 사이 로그인이 풀렸거나 정지됐다
      if (!go) return focus(fieldId(`section-${missing}`));
    }
    const id = await save.run(values);
    if (id) void navigate(paths.post(id), { replace: true, state: { saved: true } });
  };

  /* ---------- 종류 전환 (작성 모드만) ---------- */
  const changeType = async (next: PostTypeParam) => {
    const nextType = postTypeToEnum(next);
    if (nextType === values.type) return;
    const hasText = REQUIRED_SECTIONS[values.type].some((k) => isFilled(values.sections[k]));
    if (hasText) {
      const ok = await confirm({
        title: '글 종류를 바꿀까요?',
        body: '지금 쓴 항목 내용은 지워져요.',
        confirmLabel: '바꾸기',
        cancelLabel: '그대로 두기',
      });
      if (!ok) return;
    }
    setValues((x) => ({ ...x, type: nextType, sections: {} }));
  };

  const cancel = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) void navigate(-1);
    else void navigate(postId ? paths.post(postId) : paths.posts({ type: postTypeFromEnum(values.type) }));
  };

  const typeTabs = (
    <fieldset className={s.typeSet} disabled={mode === 'edit'}>
      <legend className="visually-hidden">글 종류</legend>
      <Segmented
        items={TYPE_ITEMS}
        value={postTypeFromEnum(values.type)}
        onChange={(t) => void changeType(t)}
        ariaLabel="글 종류"
      />
      {mode === 'edit' ? <p className={s.typeLocked}>등록한 글은 종류를 바꿀 수 없어요.</p> : null}
    </fieldset>
  );

  return (
    <>
      <PageTitle title={mode === 'new' ? '글쓰기' : '글 수정'} actions={typeTabs} />

      <div className={s.banners}>
        {mode === 'new' && isSundayLate(serverNow) ? (
          <InfoBox tone="warn" icon="clock" role="status">
            일요일 자정 전에 올려야 이번 주 인증으로 들어가요.
          </InfoBox>
        ) : null}
        {lockTeam ? (
          <InfoBox tone="blue" icon="users">
            팀 글을 수정하고 있어요. 삭제는 관리자에게 문의해 주세요.
          </InfoBox>
        ) : null}
        {mode === 'edit' && finalizedWeek ? (
          <InfoBox tone="mute" icon="info">
            확정된 판정은 글을 고쳐도 바뀌지 않아요.
          </InfoBox>
        ) : null}
        {postGone ? (
          <InfoBox
            tone="red"
            icon="alert"
            role="alert"
            action={
              <LinkButton to={paths.posts()} variant="outline" size="sm">
                목록으로
              </LinkButton>
            }
          >
            삭제된 글이에요.
          </InfoBox>
        ) : null}
      </div>

      <form className={s.form} onSubmit={(e) => void submit(e)} noValidate aria-label={mode === 'new' ? '글쓰기' : '글 수정'}>
        <TextField
          id={fieldId('title')}
          label="제목"
          required
          maxLength={LIMITS.title}
          value={values.title}
          error={errors.title}
          onChange={(e) => {
            set('title', e.target.value);
            if (errors.title) setErrors((x) => ({ ...x, title: null }));
          }}
          className={s.title}
        />

        {required.map((key) => (
          <TextArea
            key={key}
            id={fieldId(`section-${key}`)}
            label={SECTION_LABEL[key]}
            required
            long
            rows={5}
            placeholder={SECTION_PLACEHOLDER[key]}
            value={values.sections[key] ?? ''}
            error={errors.sections[key] ?? null}
            onChange={(e) => {
              set('sections', { ...values.sections, [key]: e.target.value });
              if (errors.sections[key]) setErrors((x) => ({ ...x, sections: { ...x.sections, [key]: undefined } }));
            }}
          />
        ))}

        {filled === requiredCount ? (
          <InfoBox tone="ok" icon="check" role="status">
            필수 항목을 다 채웠어요. 이 글은 인증에 들어가요
          </InfoBox>
        ) : (
          <InfoBox tone="mute" icon="info" role="status">
            필수 항목을 다 채우면 인증에 들어가요 ({filled} / {requiredCount})
          </InfoBox>
        )}

        <Divider />

        <TagInput
          id={fieldId('tags')}
          tags={values.tags}
          onChange={(tags) => set('tags', tags)}
          error={errors.tags}
          onError={(message) => setErrors((x) => ({ ...x, tags: message }))}
        />

        {teams.length > 1 ? (
          <Select
            id={fieldId('team')}
            label="소속 팀"
            options={teams}
            value={values.teamId}
            disabled={lockTeam}
            onChange={(e) => set('teamId', e.target.value)}
          />
        ) : null}

        <WriteGuardBox guard={guard} at="form" leaveCopy={LEAVE_COPY.post} />
        <div className={s.buttons}>
          <Button variant="outline" onClick={cancel}>
            취소
          </Button>
          <Button id={guard.saveId} type="submit" aria-disabled={guard.blocked} loading={save.pending}>
            {mode === 'new' ? '등록' : '수정'}
          </Button>
        </div>
      </form>

      <Modal
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title={LEAVE_COPY.post.title}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => blocker.reset?.()}>
              {LEAVE_COPY.stay}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!guard.isHolding()) return blocker.proceed?.();
                // 가려던 화면이 아니라 로그인 화면 · 홈 · 정지 안내로 간다 (43-14 ③)
                blocker.reset?.();
                guard.leave();
              }}
            >
              {LEAVE_COPY.leave}
            </Button>
          </>
        }
      >
        {null}
      </Modal>
    </>
  );
}
