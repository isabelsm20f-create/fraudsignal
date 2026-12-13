// Report fraud and get help: official U.S. government services, organised by what happened.
// FraudSignal is an independent research site; it cannot take reports. Links checked 13 December 2026.
import React from "react";
import { Page, Note, useQ } from "./_lib/layout.jsx";

const CFPB = "https://www.consumerfinance.gov/complaint/";
const FTC = "https://reportfraud.ftc.gov/";
const IDT = "https://www.identitytheft.gov/";

export default function Dashboard() {
  useQ("report");
  return (
    <Page
      slug="report"
      kicker="Report fraud and get help"
      title="Been targeted by fraud? Here is where to report it"
      standfirst="FraudSignal is an independent research site and cannot take reports. These official U.S. government services can, and reporting helps others: your complaint becomes part of the data that sites like this one analyse."
    >
      <div style={{ height: 24 }} />
      <div className="help-grid">
        <section className="help tone-rose" aria-labelledby="h1">
          <h2 id="h1">Money left your account without your permission</h2>
          <ol>
            <li>Contact your bank, card issuer or payment app straight away, using the number on your card or in the app. Acting quickly can limit what you lose.</li>
            <li>If the company does not resolve it, <a href={CFPB}>submit a complaint to the CFPB</a>. The company is asked to respond, usually within 15 days.</li>
          </ol>
        </section>
        <section className="help tone-sand" aria-labelledby="h2">
          <h2 id="h2">You were tricked into sending money</h2>
          <ol>
            <li>Tell the bank or app you paid with, and ask whether the payment can be stopped or recovered.</li>
            <li>Report the scam to the Federal Trade Commission at <a href={FTC}>ReportFraud.ftc.gov</a>.</li>
            <li>If it happened online, you can also report it to the FBI's <a href="https://www.ic3.gov/">Internet Crime Complaint Center (IC3)</a>.</li>
          </ol>
        </section>
        <section className="help tone-lavender" aria-labelledby="h3">
          <h2 id="h3">Someone is using your identity</h2>
          <ol>
            <li>Report it and get a personal recovery plan at <a href={IDT}>IdentityTheft.gov</a>.</li>
            <li>Consider a security freeze on your credit reports: <a href="https://www.usa.gov/credit-freeze">how to place or lift a freeze (USA.gov)</a>.</li>
            <li>If a debt collector contacts you about a debt that is not yours, you can dispute it and <a href={CFPB}>complain to the CFPB</a>.</li>
          </ol>
        </section>
        <section className="help tone-blue" aria-labelledby="h4">
          <h2 id="h4">Not sure where to go</h2>
          <ol>
            <li>USA.gov lists the right agency for each kind of scam: <a href="https://www.usa.gov/where-report-scams">where to report a scam</a>.</li>
            <li>The CFPB explains common frauds and how to protect yourself: <a href="https://www.consumerfinance.gov/consumer-tools/fraud/">fraud and scams</a>.</li>
          </ol>
        </section>
      </div>
      <Note kind="info" title="About these links">
        <p>FraudSignal is not affiliated with the CFPB, the FTC, the FBI or USA.gov. The links go to their official websites. In an emergency, or if you are in immediate danger, call 911.</p>
      </Note>
    </Page>
  );
}
