# 사업 실적 대시보드

센터의 사업 실적과 만족도를 입력하고 집계하는 웹 앱입니다. 비밀번호로 로그인해야 실적을 볼 수 있습니다.

- `index.html`: 웹에 보이는 파일. 직접 고치지 않고 아래 명령으로 만듭니다.
- `src/dashboard.html`: 대시보드 원본
- `src/shim.js`: 로그인, 저장(Firebase), 백업
- `src/firestore.rules`: Firestore에 게시한 보안 규칙

```
npm install
npm run build
```

실적과 비밀번호는 이 저장소에 올리지 않습니다.
