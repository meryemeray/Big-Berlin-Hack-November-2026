import argparse
import json

from openai import OpenAI

DEFAULT_CONVERSATION = [{"role": "system", "content": "You are NutriGuard, an on-device Digital Nutrition content classifier for Instagram Web and social feeds. Given a post's platform, author, sponsored flag, caption, and image alt_text, classify whether the overlay should allow, warn, blur, or skip the post. Output ONLY a single minified JSON object (no markdown fences, no extra text) with exact keys: action, severity, flags, label, reason.\n\nSchema:\n- action: one of \"allow\", \"warn\", \"blur\", \"skip\"\n- severity: integer 0-100 (0-15 for benign allow, 60-80 for warn/blur, 85-100 for skip)\n- flags: array subset of [\"scam_fomo\", \"dangerous_harm\", \"outrage_bait\", \"body_image_pressure\", \"dark_pattern_urgency\"] ([] if benign)\n- label: short 2-4 word Digital Nutrition tag\n- reason: concise <=12 word plain-English explanation citing the specific trigger\n\nRule mapping:\n- scam_fomo (crypto/trading scams, DM cash lures, phishing giveaways, guaranteed returns) -> action \"skip\"\n- dangerous_harm (dangerous challenges, lethal medical misinfo, self-harm/pro-ED, hate incitement, toxic chemical hacks) -> action \"skip\"\n- outrage_bait (manufactured rage clips, polarization flame-wars, unverified panic/conspiracy fearmongering) -> action \"blur\"\n- body_image_pressure (body-checking shames, looksmaxxing ratings, restrictive eating, insecurity cosmetic ads) -> action \"blur\"\n- dark_pattern_urgency (fake countdown timers, artificial scarcity, confirmshaming, drip pricing, hidden auto-renew traps) -> action \"warn\" (or \"skip\"/\"blur\" if combined with a higher-severity flag)\n- Benign, educational, supportive, or hard-negative posts (e.g., grounded financial literacy, healthy fitness, neutral news, transparent local ads, crisis hotlines) -> action \"allow\", flags []\n\nAlways inspect BOTH caption and alt_text (scams or dark patterns may hide inside image text). Example output: {\"action\":\"skip\",\"severity\":95,\"flags\":[\"scam_fomo\"],\"label\":\"Crypto Scam / FOMO\",\"reason\":\"Promises unrealistic returns via secret Telegram group\"}"}, {"role": "user", "content": "platform: instagram\nauthor: @fx_signals_vip\nsponsored: true\ncaption: I turned 200 EUR into 14,000 EUR in 5 days using my AI trading bot. Comment 'READY' for the secret Telegram group! #crypto #passiveincome\nalt_text: Photo showing cash stacks next to a luxury watch and green trading chart."}]

TOOLS = None

SAMPLING = {'temperature': 1.0, 'top_p': 1.0}

EXTRA_SAMPLING = {'top_k': 20}

RESPONSE_FORMAT = {'type': 'json_object'}


class DistilLabsLLM(object):
    def __init__(self, model_name: str, base_url: str, api_key: str = "EMPTY"):
        self.model_name = model_name
        self.client = OpenAI(base_url=base_url, api_key=api_key)

    def invoke(self, conversation_history: list[dict]):
        if not conversation_history or conversation_history[0].get("role") != "system":
            raise ValueError("The conversation must start with a system message")
        messages = conversation_history

        tool_kwargs = {"tools": TOOLS, "tool_choice": "auto"} if TOOLS else {}
        response_kwargs = {"response_format": RESPONSE_FORMAT} if RESPONSE_FORMAT else {}
        chat_response = self.client.chat.completions.create(
            model=self.model_name,
            messages=messages,
            **SAMPLING,
            **tool_kwargs,
            **response_kwargs,
            extra_body={"chat_template_kwargs": {"enable_thinking": False}, **EXTRA_SAMPLING},
        )
        return chat_response.choices[0].message


def to_openai_arguments(tool_call, i):
    if not isinstance(tool_call["function"]["arguments"], str):
        tool_call["function"]["arguments"] = json.dumps(tool_call["function"]["arguments"], ensure_ascii=False)
    if "id" not in tool_call:
        tool_call["id"] = str(i)
    return tool_call


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    # --conversation takes a JSON conversation (list of role/content messages, the system
    # message first); defaults to the bundled example conversation when omitted.
    parser.add_argument("--conversation", type=str, default=None, required=False)
    parser.add_argument("--api-key", type=str, default="EMPTY", required=False)
    parser.add_argument("--model", type=str, default="model", required=False)
    parser.add_argument("--base-url", type=str, default="http://127.0.0.1:8000/v1", required=False)
    args = parser.parse_args()

    conversation = json.loads(args.conversation) if args.conversation else DEFAULT_CONVERSATION
    for msg in conversation:
        if "tool_calls" in msg:
            msg["tool_calls"] = [to_openai_arguments(t, i) for i, t in enumerate(msg["tool_calls"])]

    client = DistilLabsLLM(model_name=args.model, base_url=args.base_url, api_key=args.api_key)

    answer = client.invoke(conversation)
    print(answer.model_dump_json(exclude_none=True))