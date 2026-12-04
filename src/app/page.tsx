import Link from "next/link";
import InteractionStudies from "@/components/InteractionStudies";
import LinkArrow from "@/components/LinkArrow";

export default function Home() {
  return (
    <div className="home-page home-with-studies"><div className="container home-wrap">
      <div className="home-text">
        <h1 className="home-title">Hey, I&apos;m<br />Zubair<span className="period">.</span></h1>
        <div className="home-intro">
          <p>
            I build AI/ML systems at <span className="home-ford-logo" role="img" aria-label="Ford" />
            <br />
            I hold a master&apos;s degree in Data Science from <strong>Columbia University</strong>.
          </p>
          <p>
            Outside work, I <Link href="/blog">write <span aria-hidden="true"><LinkArrow /></span></Link>{' '}
            about computer science, life, and travel, <Link href="/frames">photograph <span aria-hidden="true"><LinkArrow /></span></Link>{' '}
            the places I visit, and keep a <Link href="/motion">fitness log <span aria-hidden="true"><LinkArrow /></span></Link>.
          </p>
        </div>
      </div>
    </div><InteractionStudies /></div>
  );
}
