import type { Metadata } from "next";
import data from "@/content/places.json";
import { localPath } from "@/lib/lesson/media";
import { Photos } from "./Photos";
import styles from "./places.module.css";

export const metadata: Metadata = { title: "Площадки" };

const local = (url: string) => localPath(url) ?? url;

export default function PlacesPage() {
  return (
    <>
      <section className={styles.hero} style={{ backgroundImage: `url("${local(data.hero)}")` }}>
        <h1>
          Открывайте новые места
          <br /> в центре Москвы
          <br /> с лекциями Level One
        </h1>
      </section>

      <div className={styles.list}>
        {data.places.map((place) => (
          <section key={place.name} className={styles.place}>
            <div>
              <h2>{place.name}</h2>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {place.logo && <img src={local(place.logo)} alt="" className={styles.logo} loading="lazy" />}
              <p className={styles.station}>{place.station}</p>
              <p>{place.address}</p>
            </div>
            <Photos photos={place.photos.map(local)} name={place.name} />
            {place.route.length > 0 && (
              <details className={styles.route}>
                <summary>Как добраться</summary>
                <div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {place.routeMap && <img src={local(place.routeMap)} alt={`Схема проезда: ${place.name}`} loading="lazy" />}
                  <div>
                    {place.route.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                </div>
              </details>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
