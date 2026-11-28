"use client";

import { messages } from "@/lib/i18n";

export default function GlobalError({ reset }: { reset: () => void }) {
  return <html lang="kk">
    <body>
      <main>
        <h1>{messages.unexpectedError[0]}</h1>
        <p lang="ru">{messages.unexpectedError[1]}</p>
        <p lang="en">{messages.unexpectedError[2]}</p>
        <button type="button" onClick={reset}>{messages.retryPage[0]}</button>
      </main>
    </body>
  </html>;
}
