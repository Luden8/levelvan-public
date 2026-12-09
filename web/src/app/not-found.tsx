import Link from "next/link";

export default function NotFound() {
  return (
    <section className="section">
      <div className="container" style={{ textAlign: "center", paddingBlock: 80 }}>
        <h1 style={{ marginBottom: 16 }}>Такой страницы нет</h1>
        <Link href="/bigcourses" className="btn">
          Открыть каталог
        </Link>
      </div>
    </section>
  );
}
