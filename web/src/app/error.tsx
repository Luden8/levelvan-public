"use client";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <section className="section">
      <div className="container" style={{ textAlign: "center", paddingBlock: 80 }}>
        <h1 style={{ marginBottom: 16 }}>Не получилось загрузить страницу</h1>
        <p style={{ marginBottom: 24 }}>Попробуйте ещё раз через минуту.</p>
        <button type="button" className="btn" onClick={() => retry()}>
          Повторить
        </button>
      </div>
    </section>
  );
}
