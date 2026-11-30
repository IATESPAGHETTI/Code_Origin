"""Discord front-end for the ChangeGuard + CodeOrigin platform.

Talks ONLY to the bridge. Slash commands: /analyze /why /prs /tests /ci /status.
Report cards carry Approve / Request-changes / Generate-tests buttons; only members with
LEAD_ROLE (or server admins) can decide. A watcher posts a card for every new PR automatically.
"""
import asyncio
import os
import re

import discord
import httpx
from discord import app_commands

import answer_footer
import tests_format

TOKEN = os.environ["DISCORD_TOKEN"]
GUILD_ID = int(os.environ.get("DISCORD_GUILD_ID", "0")) or None
PR_CHANNEL_ID = int(os.environ.get("DISCORD_PR_CHANNEL_ID", "0")) or None
BRIDGE = os.environ.get("BRIDGE_URL", "http://platform-bridge:8300")
ROUTER = os.environ.get("LLM_ROUTER_URL", "http://platform-llm-router:8400")  # optional: only to say which model answered
LEAD_ROLE = os.environ.get("LEAD_ROLE", "ChangeGuard Lead")
WATCH_SECONDS = int(os.environ.get("WATCH_SECONDS", "30"))
RISK_COLOR = {"LOW": 0x2ECC71, "MEDIUM": 0xF1C40F, "HIGH": 0xE67E22, "CRITICAL": 0xE74C3C}

intents = discord.Intents.default()
intents.message_content = True  # lets the bot read a repo link pasted in chat
client = discord.Client(intents=intents)
REPO_MSG = re.compile(r"^\s*(?:https?://github\.com/)?([\w.-]+/[\w.-]+?)(?:\.git)?/?\s*$")
tree = app_commands.CommandTree(client)
seen_prs: set[str] = set()


async def api(method: str, path: str, **kw):
    async with httpx.AsyncClient(timeout=300) as h:
        r = await h.request(method, f"{BRIDGE}{path}", **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"{r.status_code}: {r.text[:200]}")
    return r.json()


async def provider():
    """The llm-router's current mode (local or DeepSeek), or None when it is not running."""
    try:
        async with httpx.AsyncClient(timeout=2) as h:
            return (await h.get(f"{ROUTER}/provider")).json()
    except Exception:
        return None


def clip(text, n=1000):
    text = str(text or "-")
    return text if len(text) <= n else text[: n - 1] + "..."


def pr_list(payload):
    return payload.get("prs", payload) if isinstance(payload, dict) else payload


def is_lead(member) -> bool:
    return bool(member.guild_permissions.administrator or any(r.name == LEAD_ROLE for r in member.roles))


def report_embed(rep: dict) -> discord.Embed:
    risk = rep.get("risk") or "UNKNOWN"
    e = discord.Embed(
        title=f"PR {rep['pr_id']}: {rep.get('title') or ''}"[:250],
        color=RISK_COLOR.get(risk, 0x95A5A6),
        description=clip(rep.get("explanation"), 1800),
    )
    a = rep.get("analysis") or {}
    e.add_field(name="Risk", value=f"**{risk}**", inline=True)
    e.add_field(name="Changed files", value=str(a.get("changed_files", "?")), inline=True)
    e.add_field(name="Affected modules", value=str(a.get("affected_modules", "?")), inline=True)
    ev = rep.get("evidence") or []
    if ev:
        lines = "\n".join(f"`{x['file']}` ({x.get('line_range', '')})" for x in ev[:5])
        e.add_field(name="Evidence", value=clip(lines), inline=False)
    for h in rep.get("history") or []:
        val = clip(h.get("answer")) if h.get("available") else f"_unavailable: {h.get('error', '')[:100]}_"
        e.add_field(name=f"Why `{h['file']}`"[:250], value=val, inline=False)
    if rep.get("history_note"):
        e.set_footer(text=rep["history_note"])
    return e


def tests_embeds(pr_id: str, d) -> list[discord.Embed]:
    """One summary embed, then one embed per generated file with its code in a fenced block."""
    out = []
    for n, (title, text) in enumerate(tests_format.pages(pr_id, d)):
        out.append(discord.Embed(title=title, description=text, color=0x3498DB if n == 0 else 0x95A5A6))
    return out


async def send_tests(i: discord.Interaction, pr_id: str, d):
    embeds = tests_embeds(pr_id, d)
    for k in range(0, len(embeds), 10):  # Discord allows 10 embeds per message
        await i.followup.send(embeds=embeds[k : k + 10])


class PRView(discord.ui.View):
    def __init__(self, pr_id: str):
        super().__init__(timeout=None)
        self.pr_id = pr_id

    async def _decide(self, i: discord.Interaction, decision: str, label: str):
        if not is_lead(i.user):
            return await i.response.send_message(
                f"Only members with the **{LEAD_ROLE}** role can decide.", ephemeral=True)
        await api("POST", f"/pr/{self.pr_id}/decision", json={"decision": decision, "actor": str(i.user)})
        await i.response.send_message(f"{label} PR {self.pr_id} - recorded for **{i.user.display_name}**.")

    @discord.ui.button(label="Approve", style=discord.ButtonStyle.success)
    async def approve(self, i: discord.Interaction, _):
        await self._decide(i, "approved", "Approved")

    @discord.ui.button(label="Request changes", style=discord.ButtonStyle.danger)
    async def changes(self, i: discord.Interaction, _):
        await self._decide(i, "changes_requested", "Changes requested on")

    @discord.ui.button(label="Generate tests", style=discord.ButtonStyle.secondary)
    async def gen_tests(self, i: discord.Interaction, _):
        await i.response.defer(thinking=True)
        await send_tests(i, self.pr_id, await api("POST", f"/pr/{self.pr_id}/tests"))


@tree.command(description="Analyze a PR: risk + repository history")
@app_commands.describe(pr_id="PR id, e.g. 1", repo="CodeOrigin repo (owner/name); optional")
async def analyze(i: discord.Interaction, pr_id: str, repo: str = ""):
    await i.response.defer(thinking=True)
    try:
        rep = await api("POST", f"/pr/{pr_id}/report", params={"repo": repo} if repo else {})
    except Exception as exc:
        return await i.followup.send(f"Analysis failed: {exc}")
    await i.followup.send(embed=report_embed(rep), view=PRView(pr_id))


def answer_embed(question: str, d: dict, prov: dict | None = None) -> discord.Embed:
    e = discord.Embed(title=clip(question, 250), description=clip(d.get("answer"), 3800),
                      color=0xE67E22 if d.get("refused") else 0x3B5BDB)
    cites = d.get("citations") or d.get("sources") or []
    if cites:
        seen, lines = set(), []
        for c in cites:
            if c.get("ref") in seen:
                continue
            seen.add(c.get("ref"))
            label = c.get("title") or c.get("source_type") or ""
            lines.append(f"[`{c.get('ref')}`]({c['url']}) {clip(label, 60)}" if c.get("url") else f"`{c.get('ref')}` {clip(label, 60)}")
        lines = lines[:6]
        e.add_field(name="Closest matches (not used as evidence)" if d.get("refused") else "Sources", value=clip(chr(10).join(lines)), inline=False)
    e.set_footer(text=answer_footer.footer(d, prov))
    return e


@tree.command(description="Ask why code was built a certain way (CodeOrigin)")
async def why(i: discord.Interaction, question: str, repo: str = ""):
    await i.response.defer(thinking=True)
    try:
        d = await api("POST", "/why", json={"question": question, "repo": repo, "actor": str(i.user)})
    except Exception as exc:
        return await i.followup.send(f"Failed: {exc}")
    await i.followup.send(embed=answer_embed(question, d, await provider()))


async def select_repo(repo: str, member) -> str:
    if not is_lead(member):
        return f"Only members with the **{LEAD_ROLE}** role can switch the active repo."
    try:
        r = await api("POST", "/repo/select", json={"repo": repo, "actor": str(member)})
    except Exception as exc:
        return f"Could not select `{repo}`: {exc}"
    note = ("\nProblems: " + "; ".join(r["errors"])) if r["errors"] else ""
    history = ("CodeOrigin already has its history indexed." if (r.get("codeorigin") or {}).get("reused")
               else "CodeOrigin is ingesting its history (this can take a few minutes).")
    return f"Active repo is now **{r['repo']}**. ChangeGuard is loading its PRs. {history} Both sites switch automatically.{note}"


@tree.command(description="Set the active GitHub repo for ChangeGuard and CodeOrigin")
@app_commands.describe(repo="GitHub URL or owner/name")
async def repo(i: discord.Interaction, repo: str):
    await i.response.defer(thinking=True)
    await i.followup.send(await select_repo(repo, i.user))


@client.event
async def on_message(msg: discord.Message):
    """In the PR channel (or when the bot is @mentioned anywhere):
    a GitHub link / owner/name switches the active repo; any other message is a question for CodeOrigin."""
    if msg.author.bot:
        return
    mentioned = client.user in msg.mentions
    if not mentioned and (not PR_CHANNEL_ID or msg.channel.id != PR_CHANNEL_ID):
        return
    text = (msg.content or "").replace(f"<@{client.user.id}>", "").replace(f"<@!{client.user.id}>", "").strip()
    if len(text) < 3:
        return
    m = REPO_MSG.match(text)
    async with msg.channel.typing():
        if m:
            await msg.reply(await select_repo(m.group(1), msg.author))
            return
        try:
            d = await api("POST", "/why", json={"question": text, "actor": str(msg.author)})
        except Exception as exc:
            await msg.reply(f"Couldn't answer: {exc}")
            return
    await msg.reply(embed=answer_embed(text, d, await provider()))


@tree.command(description="List open PRs")
async def prs(i: discord.Interaction):
    await i.response.defer()
    items = pr_list(await api("GET", "/prs"))
    lines = [f"**{p.get('id')}** - {p.get('title')}" for p in items[:20]] or ["No PRs."]
    await i.followup.send("\n".join(lines))


@tree.command(description="Generate regression tests for a PR")
async def tests(i: discord.Interaction, pr_id: str):
    await i.response.defer(thinking=True)
    try:
        await send_tests(i, pr_id, await api("POST", f"/pr/{pr_id}/tests"))
    except Exception as exc:
        await i.followup.send(f"Failed: {exc}")


@tree.command(description="Run CI for a PR and explain failures")
async def ci(i: discord.Interaction, pr_id: str):
    await i.response.defer(thinking=True)
    try:
        d = await api("POST", f"/pr/{pr_id}/ci")
        await i.followup.send(embed=discord.Embed(title=f"CI for PR {pr_id}", description=clip(d, 3800)))
    except Exception as exc:
        await i.followup.send(f"Failed: {exc}")


@tree.command(description="Platform health and recent decisions")
async def status(i: discord.Interaction):
    await i.response.defer()
    h, dec = await api("GET", "/health/all"), await api("GET", "/decisions")
    s = "\n".join(f"{'OK  ' if v else 'DOWN'} {k}" for k, v in h["services"].items())
    d = "\n".join(f"PR {x['pr_id']}: {x['decision']} by {x['actor']}" for x in dec[:5]) or "none yet"
    await i.followup.send(f"**Services**\n{s}\n**Recent decisions**\n{d}")


async def watcher():
    """Auto-post a report card for every PR that appears while the bot is running."""
    await client.wait_until_ready()
    ch = client.get_channel(PR_CHANNEL_ID) if PR_CHANNEL_ID else None
    first = True
    while not client.is_closed():
        try:
            for p in pr_list(await api("GET", "/prs")):
                pid = str(p.get("id"))
                if pid in seen_prs:
                    continue
                seen_prs.add(pid)
                if first or not ch:  # don't flood the channel with old PRs on first start
                    continue
                rep = await api("POST", f"/pr/{pid}/report")
                await ch.send(content=f"New PR {pid} opened", embed=report_embed(rep), view=PRView(pid))
            first = False
        except Exception as exc:
            print("watcher:", exc)
        await asyncio.sleep(WATCH_SECONDS)


@client.event
async def on_ready():
    if GUILD_ID:
        g = discord.Object(id=GUILD_ID)
        tree.copy_global_to(guild=g)
        await tree.sync(guild=g)
    else:
        await tree.sync()
    client.loop.create_task(watcher())
    print(f"bot online as {client.user}")


client.run(TOKEN)
