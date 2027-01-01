import { describe, expect, it } from 'vitest';
import { BANNER_TEXT, bannerSentences, GRASS_TODAY_NOTE, GRASS_TODAY_NOTE_SENTENCES, pickHomeBanner, TEAM_GRASS_TODAY_NOTE_SENTENCES, type HomeBannerInput } from './banner';

const base: HomeBannerInput = { isPenaltyTarget: false, grassStatus: 'OK', skipReason: null, liveStatus: 'NOT_YET', privateContributionSuspected: false };

describe('pickHomeBanner (CM-01 ⑥, ACC-HOME-05)', () => {
  it('아무 조건도 없으면 배너 없음', () => {
    expect(pickHomeBanner(base)).toBeNull();
  });

  it('모두 참이면 E-39 하나만 · E-39를 끄면 E-32', () => {
    const all: HomeBannerInput = {
      ...base,
      privateContributionSuspected: true,
      grassStatus: 'FAILED',
      skipReason: 'FIRST_WEEK',
      liveStatus: 'EXCLUDED',
    };
    expect(pickHomeBanner(all)).toEqual({ key: 'privateContribution', tone: 'warn', text: 'GitHub에서 비공개 기여 표시를 켜야 잔디가 반영돼요.' });
    expect(pickHomeBanner({ ...all, privateContributionSuspected: false })).toEqual({
      key: 'grassFailed',
      tone: 'warn',
      text: '잔디를 불러오지 못했어요. 새로고침을 누르면 다시 불러와요.',
    });
  });

  it('D1 = A (흐름문구 27-8): E-32는 홈에서 [새로고침]을 가리키고, 버튼이 없는 화면(주간 활동)은 다시 열어 보라고 한다 (38-18 ②)', () => {
    const failed = { ...base, grassStatus: 'FAILED' };
    expect(pickHomeBanner(failed)?.text).toBe('잔디를 불러오지 못했어요. 새로고침을 누르면 다시 불러와요.');
    expect(pickHomeBanner({ ...failed, refreshButton: false })?.text).toBe('잔디를 불러오지 못했어요. 잠시 뒤에 다시 열어 보세요.');
  });

  it('E-08 아이디 변경은 E-32 자리', () => {
    expect(pickHomeBanner({ ...base, grassStatus: 'IDENTITY_MISMATCH', skipReason: 'FIRST_WEEK' })).toEqual({
      key: 'grassIdentity',
      tone: 'warn',
      text: 'GitHub 아이디가 바뀌었어요. 다시 로그인하면 잔디가 연결돼요.',
    });
  });

  it('E-36 첫 참가 주가 E-46 면제보다 먼저', () => {
    expect(pickHomeBanner({ ...base, skipReason: 'FIRST_WEEK', liveStatus: 'EXEMPT' })?.key).toBe('firstWeek');
    expect(pickHomeBanner({ ...base, skipReason: 'FIRST_WEEK' })?.text).toBe('처음 팀에 들어간 주라 이번 주는 인증하지 않아도 괜찮아요.');
  });

  // 흐름문구 33 W9 = A(PM 판단 P-H1, 2026-12-14): 첫 주 배너와 같은 꼴. 홈 · 주간 활동이 이 상수 하나를 쓴다(동일성 ①)
  it('E-46 면제 주간: 전체 · 개인 면제 모두', () => {
    for (const skipReason of ['EXEMPTION_PERIOD', 'PERSONAL_EXEMPTION']) {
      expect(pickHomeBanner({ ...base, skipReason, liveStatus: 'EXEMPT' })).toEqual({ key: 'exempt', tone: 'blue', text: '이번 주는 면제 주간이라 인증하지 않아도 괜찮아요.' });
    }
    expect(pickHomeBanner({ ...base, liveStatus: 'EXEMPT' })?.key).toBe('exempt');
  });

  // 흐름문구 40-7 (2026-12-22): 이용 정지 주만 맨 앞에 더하고 나머지 차례는 그대로
  it('이용 정지가 있던 주는 E-39 · E-32 · E-08보다 먼저 — 첫 주와 같은 색', () => {
    const expected = { key: 'suspendedWeek', tone: 'blue', text: '이번 주는 이용 정지가 있던 주라 인증하지 않아도 괜찮아요.' };
    const suspended: HomeBannerInput = { ...base, skipReason: 'SUSPENDED', liveStatus: 'EXCLUDED' };
    expect(pickHomeBanner(suspended)).toEqual(expected);
    expect(pickHomeBanner({ ...suspended, privateContributionSuspected: true })).toEqual(expected);
    for (const grassStatus of ['FAILED', 'IDENTITY_MISMATCH']) expect(pickHomeBanner({ ...suspended, grassStatus })).toEqual(expected);
  });

  it('팀 없음(NO_TEAM) · 벌칙 대상은 배너가 아니다 (E-40은 ④ 카드 몫)', () => {
    expect(pickHomeBanner({ ...base, skipReason: 'NO_TEAM', liveStatus: 'EXCLUDED' })).toBeNull();
    expect(pickHomeBanner({ ...base, isPenaltyTarget: true })).toBeNull();
  });
});

describe('GRASS_TODAY_NOTE (H-01 T8)', () => {
  it('G12: 내 잔디용(홈 · 팀 없는 홈 · 주간 활동)과 팀 현황판용 — 문장마다 40자 이내', () => {
    expect(GRASS_TODAY_NOTE).toBe('오늘 GitHub 기여는 보통 몇 분이면 보여요. GitHub에서 늦을 때도 있어요. 기록글은 바로 반영돼요.');
    expect(TEAM_GRASS_TODAY_NOTE_SENTENCES.join(' ')).toBe('팀원의 오늘 GitHub 기여는 조금 늦게 보일 수 있어요. 기록글은 바로 반영돼요.');
    for (const sentence of [...GRASS_TODAY_NOTE_SENTENCES, ...TEAM_GRASS_TODAY_NOTE_SENTENCES]) expect(sentence.length).toBeLessThanOrEqual(40);
  });
});

describe('문장 단위 (시각규격 16-6)', () => {
  it('E-32는 두 문장, 반영 안내는 세 문장, 이으면 원래 글자 · 나머지 배너는 한 문장', () => {
    expect(GRASS_TODAY_NOTE_SENTENCES.join(' ')).toBe(GRASS_TODAY_NOTE);
    expect(bannerSentences({ text: BANNER_TEXT.grassFailed })).toEqual(['잔디를 불러오지 못했어요.', '새로고침을 누르면 다시 불러와요.']);
    expect(bannerSentences({ text: BANNER_TEXT.grassFailedReopen })).toEqual(['잔디를 불러오지 못했어요.', '잠시 뒤에 다시 열어 보세요.']);
    for (const text of [BANNER_TEXT.suspendedWeek, BANNER_TEXT.exempt, BANNER_TEXT.firstWeek, BANNER_TEXT.grassIdentity, BANNER_TEXT.privateContribution]) {
      expect(bannerSentences({ text })).toEqual([text]);
    }
  });
});
