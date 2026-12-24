---
name: routinelog-workflow
description: RoutineLog(복약·영양제·습관·운동 기록, com.hwetj.routinelog, Expo SDK 58 + SQLite)를 수정할 때 읽는 작업 규칙. DB 스키마, 스케줄/알림, 비서 제공자, 운동 기록, 빌드 전에 사용.
---

# RoutineLog 작업 규칙
복약·영양제 알림과 습관·운동 기록 앱. 캘린더 앱과는 별개. 데이터는 기기 SQLite(`routinelog.db`).

## 구조
- `src/lib/` 순수 로직: `schedule`(매일·요일·N일마다·주 N회), `streak`, `stats`, `notifyPlan`, `channels`(소리/진동/조용히 알림 채널), `workout`, `backup`, `csv`, `dates`.
- `src/db/` `schema.ts`, `repo.ts`, `workoutRepo.ts`, `native.ts`(JS 래퍼). `src/store.tsx`, `src/workoutStore.tsx`. `src/notify.ts` 알림 예약.
- `src/app/` 라우트: `(tabs)`, `today`, `log`, `routine`, `routine-stats`, `workout`, `settings`, `add`.
- `modules/assistant-share/` Kotlin: `AssistantShareProvider`, `RoutineApi`/`RoutineSql`, `SharedDb`, `RoutineDbModule`.
- 딥링크 `routinelog://` (README 참조).

## DB / 비서 제공자 — 가장 위험한 부분
- **expo-sqlite 를 쓰지 않는다.** 앱은 `RoutineDbModule` → `SharedDb` 의 단일 연결로 SQL 을 실행하고 제공자도 같은 연결을 쓴다. 연결은 프로세스 수명 동안 하나, 닫지 않음, WAL 없음. 모든 DB 작업은 단일 스레드 실행기 + 하나의 `Semaphore`(10초 안에 못 얻으면 `busy`, JS 트랜잭션은 60초 안전장치).
- 시작 시 `quick_check` 실패하면 DB 를 `routinelog.db.corrupt-<시각>` 로 이름만 바꿔 보존하고 새로 만든다. 손상 파일을 지우지 않는다.
- 규칙 변경 순서: ① `docs/provider-sql.md` ② `tests/provider/routine.py` + 테스트 ③ Kotlin. Kotlin 은 이 환경에서 못 돌리므로 Python 참조 구현이 기준.
- 스키마를 바꾸면 `src/db/schema.ts` 와 `tests/provider/schema.py` 를 같이 고친다 (`__tests__/schema-parity.test.ts` 가 비교; `times_routine` 인덱스와 `routines.notify_style` 는 앱 전용). `logs_slot` 은 표현식 인덱스가 아니라 **부분 인덱스** `WHERE slot IS NOT NULL` 이다. 슬롯 없는 복약 루틴의 하루 1회는 코드가 `slot IS NULL` 로 지킨다.
- 제공자: authority `com.hwetj.routinelog.assistant`, 호출자가 `com.hwetj.assistant` 일 때만(그 외 `forbidden`). 메서드 `ping`(DB 안 염)·`query`·`log`·`undo`. 오류 코드 `forbidden no_db unknown_method invalid ambiguous not_found already_done busy db_error unavailable`.
- 앱은 포그라운드 복귀 때 DB 를 다시 읽고 알림을 재예약한다.

## 알림 주의
- 앞으로 14일치를 개별 예약하고, 체크하면 해당 슬롯 알림·재알림을 취소한다. 앱을 14일간 안 열면 끊기는 건 알려진 한계(끊기기 하루 전 `routine-horizon` 안내 알림).
- 알림의 "했어요" 버튼은 앱을 앞으로 가져와 기록한다(백그라운드 처리 아님). "하루 시작 시각"을 자정이 아닌 값으로 쓸 때의 놓침 판정 한계가 README 에 있다.

## 확인 (CI 와 동일)
```bash
npx tsc --noEmit && npx eslint .
for tz in Asia/Seoul America/Los_Angeles UTC; do TZ=$tz npx jest; done
python3 -m unittest tests.provider.test_provider tests.provider.test_parity
```
- 날짜·스케줄 로직은 시간대 3종에서 모두 통과해야 한다.
- 빌드: `build-apk.yml`(arm64) → Releases `apk-<번호>`. 에뮬레이터 테스트(`emulator-test.yml`, `scripts/emulator-check.sh`)는 불안정할 수 있으니 로그로 원인을 보고 1회만 재실행.

## 커밋 / PR (반드시)
- 작성자는 정회창 / hwet-j (`81364742+hwet-j@users.noreply.github.com`). 로컬 git 설정이 다르면 `-c user.name=정회창 -c user.email=81364742+hwet-j@users.noreply.github.com` 로 지정.
- Claude 표기 금지: Co-Authored-By, 세션 링크, "Generated with" 문구, 모델 이름을 커밋·PR·코드 주석에 넣지 않는다.
- 브랜치 이름에 "claude" 금지. main 에 직접 푸시하지 않고 브랜치 → PR.
- GitHub 는 `gh api` REST 만 사용(GraphQL·`gh pr` 불가). 원격 브랜치 삭제 금지.
- PR 생성: `gh api repos/hwet-j/routinelog/pulls -f title=… -f head=… -f base=main -f body=…`
- CI 실패는 원인 분석 후 수정. 재실행은 1회까지. 테스트를 끄거나 건너뛰지 않는다.
- 사용자가 "머지해줘"라고 할 때만 머지: `gh api -X PUT repos/hwet-j/routinelog/pulls/N/merge -f merge_method=squash -f commit_title=…`
- 머지 후 main 빌드는 머지 커밋의 `head_sha` 로 찾아서 기다린다.

## 응답 방식
- 짧게. 시간은 KST. 확인한 것과 못 한 것을 구분하고, 실기기 확인이 없으면 한 줄로 밝힌다.
- 공식 문서 기준으로 답한다. 개인정보를 외부 서비스로 보내지 않는다.
