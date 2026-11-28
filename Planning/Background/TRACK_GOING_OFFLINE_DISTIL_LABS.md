# Primary Track: Going Offline by Distil Labs

> **Track Prize:** **€2,500**
> **One-liner:** Build an AI app that works with no internet: fine-tune a small model with Distil Labs and run it on your own laptop (or phone).

---

## The Problem

Most AI apps send every request to a big cloud LLM. Your data leaves the device, every call costs money, and nothing works when the connection drops. For focused tasks (sorting, labeling, extracting, following commands), a small model trained for the job is often as accurate as the big one — and small enough to run on your own machine.

## Your Goal

1. Pick **one focused job** your app needs a model for.
2. Define what the model has to do, write a few examples, and fine-tune a small model with **Distil Labs**.
3. Build an app around it that **runs locally**.
4. Show that your model **holds up against a big cloud model / improves over the base model** on your task.

### Example Ideas (from Distil Labs)
- Inbox sorter that labels your email as it arrives
- Voice commands for your laptop
- Redactor that masks names and personal details in documents
- Bank transaction categorizer
- Field notes to structured reports, with no signal
- Action items from meeting transcripts
- Scam message filter on your phone
- Plain English to shell commands

---

## How It Works

1. **Sign up** for Distil Labs and get **$200 in free credits** (no card required; credits can be topped up if you run out).
2. **Describe your task** and write a small set of examples — a few dozen is enough to start.
3. Distil Labs uses a large **teacher model** to generate synthetic training data, then **fine-tunes a small model** for your task.
4. **Download your model** and run it locally on your machine (following the `hackathon.md` quickstart).

---

## Why This Is Hard (Key Pitfalls to Plan Around)

- **Define the task before you train:** You need clear inputs, expected outputs, and a held-out test set — all within a few hours.
- **Pick the right model size:**
  - **~350M models** handle classification well and can even run on a phone.
  - **~4B models** are needed for voice / longer answers, which can be slow on most laptops (if your laptop cannot handle it, you can host the model on Distil Labs during the hack).
- **Plan around training time:** Start your first training run **early on Saturday** and build the app while it trains.

---

## What Distil Labs Provides

- **$200 free credits** on signup (no card; top-ups available)
- `hackathon.md` quickstart guide (from task definition to local model execution)
- Example apps above as starting points
- Starter datasets for teams without their own data
- Distil Labs engineers available **on site and in Slack** all weekend

---

## Entry Requirements & Judging Criteria

### To Enter
- Train your model with **Distil Labs** and **use it in your demo**.
- Show how your model performs **against the base model on held-out examples**.

### Judging Criteria
| Criterion | Weight | Details |
| :--- | :---: | :--- |
| **Technical execution** | **40%** | Working demo + measured improvement over the base model on held-out examples |
| **Real-world usefulness** | **30%** | Practical utility and clear value of running offline / on-device |
| **Creativity** | **30%** | Originality of the task, UX, or product loop |
| **Bonus** | — | Vibes |

---

## Contacts & Support

- **Discord Channel:** [#distil-labs](https://discord.com/channels/1324101754748403782/1574082251464114226)
- **Contact:** Lev Konstantinovskiy — [Message on Discord](https://discord.com/users/1575172553666732034)
