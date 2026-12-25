import { useEffect, useState } from "react";

const LANGS = {
  amh_Ethi: { name: "Amharic", native: "አማርኛ", htmlLang: "am" },
  gaz_Latn: { name: "Afaan Oromo", native: "Afaan Oromoo", htmlLang: "om" },
};
const other = (code) => (code === "amh_Ethi" ? "gaz_Latn" : "amh_Ethi");

const ETHIOPIC = /[\u1200-\u137F]/g;
const LATIN = /[A-Za-z]/g;

// Which script is the text mostly written in? (null when there are no letters)
function detectScript(text) {
  const eth = (text.match(ETHIOPIC) || []).length;
  const lat = (text.match(LATIN) || []).length;
  if (eth + lat === 0) return null;
  return eth >= lat ? "amh_Ethi" : "gaz_Latn";
}

// Real sentences from the HornMT test set (never used for training), with the dataset's human reference.
const EXAMPLES = [
  {
    "id": "ethiosat",
    "source": "amh_Ethi",
    "text": "ኢትዮሳት በአሁኑ ጊዜ 65 ቻናሎችን ለኢትዮጵያ ቤቶች የሚያስተላልፍ ሲሆን ከእነዚህ ቻናሎች ውስጥ 16 ቱ ቀድሞውኑ ከፍተኛ ጥራት (ኤችዲ) ሆነዋል።",
    "reference": "Itiyoosaatiin ammatti chaanaalota 65, kan 16 isaanii qulqullina oolaanaa (HD) qabuu tahe gara manneen lammiiwwan Itoopiyaatti ni dabarsa.",
    "testRow": 144
  },
  {
    "id": "ashenda",
    "source": "amh_Ethi",
    "text": "አሸንዳ በትግራይ እና በአማራ ክልል ከነሐሴ 16 እስከ 21 ባለው ጊዜ ውስጥ በየዓመቱ የሚከበር ልዩ ሃይማኖታዊ እና ባህላዊ በዓል ነው።",
    "reference": "Ashendaan ayyaana addaa amantii fi aadaaa waggaa waggaan Mootummoota Naannoo Tigiraayii fi Amaaraa keessatti Hagayya 16 fi 21 gidduutti kabajamudha.",
    "testRow": 31
  },
  {
    "id": "displaced",
    "source": "gaz_Latn",
    "text": "Hokkaraa sabummaa naannoo daangaa Sudaan Kibbaatiin haga namoota 50,000 kan tahan qe'ee isaanii irraa buqqa'an.",
    "reference": "በደቡብ ሱዳን ድንበር አካባቢ እስከ 50,000 ሺህ የሚደርሱ ሰዎች በጎሳ ግጭት ምክንያት ቤታቸውን ጥለው ተሰደዋል።",
    "testRow": 247
  },
  {
    "id": "curiosity",
    "source": "gaz_Latn",
    "text": "Laaboratoriin Saayinsii Maarsii NASA konkolaataa Kiyuroositii irra keessa Maarsii irra nagaan qubachiise.",
    "reference": "የናሳው የማርስ ሳይንስ ላቦራቶሪ ኪሪዮሲቲ ሮቨር ወደ ማርስ በሰላም ደርሷል።",
    "testRow": 48
  }
];

const signed = (v) => `${v >= 0 ? "+" : "\u2212"}${Math.abs(v).toFixed(2)}`;

async function api(path, options) {
  const res = await fetch(`/api${path}`, options);
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* the reply was not JSON */
  }
  if (!res.ok) {
    const detail = data && data.detail;
    if (typeof detail === "string") throw new Error(detail);
    if (res.status >= 500) {
      throw new Error("The translation server is not responding. Make sure it is running, then try again.");
    }
    throw new Error(`Request failed (${res.status}).`);
  }
  return data;
}

export default function App() {
  const [tab, setTab] = useState("translate");
  const [source, setSource] = useState("amh_Ethi");
  const [text, setText] = useState("");
  const [output, setOutput] = useState("");
  const [meta, setMeta] = useState(null);
  const [warnings, setWarnings] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [copied, setCopied] = useState(false);
  const [example, setExample] = useState(null);
  const [health, setHealth] = useState({ state: "checking", label: "Checking server..." });
  const [limits, setLimits] = useState({ max_chars: 1500, max_sentences: 12 });

  const target = other(source);
  const detected = detectScript(text);
  const mismatch = detected && detected !== source;
  const online = health.state === "ready";

  // Is the server up, and is the model loaded?
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const data = await api("/health");
        if (!active) return;
        if (data.limits) setLimits(data.limits);
        setHealth(
          data.model_loaded
            ? { state: "ready", label: `Model ready \u00b7 ${String(data.device).toUpperCase()}` }
            : { state: "error", label: "Server up, model not loaded" }
        );
      } catch {
        if (active) setHealth({ state: "offline", label: "Server offline" });
      }
    }
    check();
    const id = setInterval(check, 8000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  // Count seconds while a translation is running.
  useEffect(() => {
    if (!loading) return undefined;
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [loading]);

  const clearResult = () => {
    setOutput("");
    setMeta(null);
    setWarnings([]);
    setError("");
  };

  const swap = () => {
    const nextText = output || "";
    setSource(target);
    setText(nextText);
    setExample(null);
    clearResult();
  };

  const loadExample = (ex) => {
    setSource(ex.source);
    setText(ex.text);
    setExample(ex);
    clearResult();
  };

  const translate = async () => {
    if (!text.trim() || loading) return;
    clearResult();
    setElapsed(0);
    setLoading(true);
    try {
      const data = await api("/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, source_lang: source, target_lang: target }),
      });
      setOutput(data.translation);
      setWarnings(data.warnings || []);
      setMeta({ seconds: data.seconds, sentences: data.sentences, device: data.device });
    } catch (err) {
      setError(err.message || "Translation failed.");
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Could not copy. Select the text and press Ctrl+C.");
    }
  };

  const showReference = example && output && text === example.text;

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">አ|A</div>
          <div>
            <h1>Amharic ↔ Afaan Oromo Translator</h1>
            <p>Fine-tuned NLLB-200 model · runs on this computer · university machine learning project</p>
          </div>
        </div>
        <div className={`status ${health.state}`} role="status">
          <span className="dot" />
          {health.label}
        </div>
      </header>

      <nav className="tabs" aria-label="Sections">
        <button className={tab === "translate" ? "tab on" : "tab"} onClick={() => setTab("translate")}>
          Translate
        </button>
        <button className={tab === "results" ? "tab on" : "tab"} onClick={() => setTab("results")}>
          Results &amp; limitations
        </button>
      </nav>

      {tab === "translate" && (
        <main>
          <section className="card">
            <div className="direction">
              <span className="lang-chip">{LANGS[source].name}</span>
              <button className="swap" onClick={swap} title="Swap direction" aria-label="Swap translation direction">
                ⇄
              </button>
              <span className="lang-chip">{LANGS[target].name}</span>
            </div>

            <div className="panes">
              <div className="pane">
                <div className="pane-head">
                  <span lang={LANGS[source].htmlLang}>{LANGS[source].native}</span>
                  <button
                    className="link"
                    onClick={() => {
                      setText("");
                      setExample(null);
                      clearResult();
                    }}
                  >
                    Clear
                  </button>
                </div>
                <textarea
                  lang={LANGS[source].htmlLang}
                  value={text}
                  maxLength={limits.max_chars}
                  placeholder={`Type or paste ${LANGS[source].name} text here...`}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (example && e.target.value !== example.text) setExample(null);
                  }}
                />
                <div className="pane-foot">
                  <span>
                    {text.length} / {limits.max_chars} characters · up to {limits.max_sentences} sentences
                  </span>
                </div>
              </div>

              <div className="pane out">
                <div className="pane-head">
                  <span lang={LANGS[target].htmlLang}>{LANGS[target].native}</span>
                  {output && (
                    <button className="link" onClick={copy}>
                      {copied ? "Copied" : "Copy"}
                    </button>
                  )}
                </div>
                <div className="output" lang={LANGS[target].htmlLang} aria-live="polite">
                  {loading ? (
                    <span className="muted">
                      Translating… {elapsed}s. On this computer it takes roughly 10 seconds per long sentence.
                    </span>
                  ) : (
                    output || <span className="muted">The translation will appear here.</span>
                  )}
                </div>
                <div className="pane-foot">
                  {meta && (
                    <span>
                      {meta.sentences} sentence{meta.sentences === 1 ? "" : "s"} · {meta.seconds}s · {meta.device.toUpperCase()}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {mismatch && (
              <div className="notice" role="alert">
                This text looks like {LANGS[detected].name}, but the source language is set to {LANGS[source].name}.{" "}
                <button
                  className="link strong"
                  onClick={() => {
                    setSource(detected);
                    clearResult();
                  }}
                >
                  Switch to {LANGS[detected].name} → {LANGS[other(detected)].name}
                </button>
              </div>
            )}
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            {warnings.map((w) => (
              <div className="notice" key={w} role="alert">
                {w}
              </div>
            ))}

            <div className="actions">
              <button className="primary" onClick={translate} disabled={loading || !text.trim() || !online}>
                {loading ? "Translating…" : "Translate"}
              </button>
              {!online && !loading && (
                <span className="muted">
                  {health.state === "checking" ? "Checking the server…" : "The translation server is not available."}
                </span>
              )}
            </div>

            {showReference && (
              <div className="reference">
                <div className="reference-head">Human reference from the HornMT dataset (for comparison)</div>
                <div lang={LANGS[target].htmlLang}>{example.reference}</div>
              </div>
            )}

            <p className="caution">
              Machine translation can be wrong, especially names, numbers and meaning. Check anything important.
            </p>
          </section>

          <section className="card">
            <h2>Try a real test sentence</h2>
            <p className="muted small">
              These sentences come from the held-out test set, so the model never saw them during training. Click one, press
              Translate, and compare with the human reference.
            </p>
            <div className="examples">
              {EXAMPLES.map((ex) => (
                <button className="example" key={ex.id} onClick={() => loadExample(ex)}>
                  <span className="example-tag">
                    {LANGS[ex.source].name} → {LANGS[other(ex.source)].name}
                  </span>
                  <span lang={LANGS[ex.source].htmlLang}>{ex.text}</span>
                </button>
              ))}
            </div>
          </section>
        </main>
      )}

      {tab === "results" && <ResultsPage />}

      <footer>
        Model: NLLB-200-distilled-600M, fine-tuned on the HornMT news corpus (CC BY 4.0). Trained on 1,600 sentence pairs only.
      </footer>
    </div>
  );
}

function ResultsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/metrics")
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <main><div className="error">{error}</div></main>;
  if (!data) return <main><p className="muted">Loading results…</p></main>;
  return <ResultsView data={data} />;
}

export function ResultsView({ data }) {
  const { dataset, training, results, error_review: review, limitations, result_notes: notes, decoding } = data;
  const colorFor = { good: "good", partly_right: "partly", wrong: "wrong" };

  return (
    <main>
      <section className="stats">
        <div className="stat">
          <div className="stat-num">{dataset.test}</div>
          <div className="stat-label">test sentences never used in training</div>
        </div>
        <div className="stat">
          <div className="stat-num">{dataset.train.toLocaleString()}</div>
          <div className="stat-label">training pairs (both directions learned together)</div>
        </div>
        <div className="stat">
          <div className="stat-num">
            {training.validation_loss_before_training} → {training.best_validation_loss}
          </div>
          <div className="stat-label">validation loss, before training → best epoch (lower is better)</div>
        </div>
      </section>

      <section className="card">
        <h2>Fine-tuned model vs. the original model</h2>
        <p className="muted small">
          Both models translated the same {dataset.test} test sentences with the same settings ({decoding.num_beams} beams, no
          repetition penalty). The ranges are 95% bootstrap ranges for the improvement.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Direction</th>
                <th>Original BLEU / chrF</th>
                <th>Fine-tuned BLEU / chrF</th>
                <th>chrF gain</th>
                <th>BLEU gain</th>
                <th>Verdict</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.direction}>
                  <td>{r.direction}</td>
                  <td>
                    {r.zero_shot.bleu.toFixed(2)} / {r.zero_shot.chrf.toFixed(2)}
                  </td>
                  <td>
                    <strong>
                      {r.fine_tuned.bleu.toFixed(2)} / {r.fine_tuned.chrf.toFixed(2)}
                    </strong>
                  </td>
                  <td>
                    {signed(r.chrf_gain.value)}
                    <span className="range"> ({signed(r.chrf_gain.ci95[0])} to {signed(r.chrf_gain.ci95[1])})</span>
                  </td>
                  <td>
                    {signed(r.bleu_gain.value)}
                    <span className="range"> ({signed(r.bleu_gain.ci95[0])} to {signed(r.bleu_gain.ci95[1])})</span>
                  </td>
                  <td>{r.verdict}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="plain">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>What the mistakes look like</h2>
        <p className="muted small">{review.method}</p>
        {review.meaning.map((m) => {
          const total = m.good + m.partly_right + m.wrong;
          return (
            <div className="bar-row" key={m.direction}>
              <div className="bar-title">{m.direction}</div>
              <div className="bar" role="img" aria-label={`${m.good} good, ${m.partly_right} partly right, ${m.wrong} wrong out of ${total}`}>
                {["good", "partly_right", "wrong"].map((k) =>
                  m[k] > 0 ? (
                    <div key={k} className={`seg ${colorFor[k]}`} style={{ width: `${(m[k] / total) * 100}%` }}>
                      {m[k]}
                    </div>
                  ) : null
                )}
              </div>
            </div>
          );
        })}
        <div className="legend">
          <span><i className="swatch good" /> meaning right</span>
          <span><i className="swatch partly" /> partly right</span>
          <span><i className="swatch wrong" /> wrong</span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Type of mistake</th>
                <th>Amharic → Oromo</th>
                <th>Oromo → Amharic</th>
              </tr>
            </thead>
            <tbody>
              {review.error_types.map((e) => (
                <tr key={e.type}>
                  <td>{e.type}</td>
                  <td>{e.amh_to_orm}</td>
                  <td>{e.orm_to_amh}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Limitations</h2>
        <ul className="plain">
          {limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
