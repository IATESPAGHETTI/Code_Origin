"""Lays a commit DAG out in lanes, like `git log --graph`, so the website only has to draw dots and lines."""


def order(commits: list[dict]) -> list[dict]:
    """Newest first, but never a parent above one of its children (clocks and rebases can disagree with ancestry)."""
    by_sha = {c["sha"]: c for c in commits}
    children = {s: 0 for s in by_sha}
    for c in by_sha.values():
        for p in c["parents"]:
            if p in children:
                children[p] += 1
    ready = sorted((c for c in by_sha.values() if children[c["sha"]] == 0), key=lambda c: c["date"])
    out = []
    while ready:
        c = ready.pop()  # newest of the commits whose children are all placed
        out.append(c)
        for p in c["parents"]:
            if p in children:
                children[p] -= 1
                if children[p] == 0:
                    ready.append(by_sha[p])
        ready.sort(key=lambda x: x["date"])
    return out


def layout(commits: list[dict]) -> dict:
    """{"commits": [... + row, lane], "edges": [{from_row, from_lane, to_row, to_lane, merge}], "lanes": n}.
    A parent outside the fetched window gets an edge that runs off the bottom (to_row = number of commits)."""
    rows = order(commits)
    lanes: list[str | None] = []  # per lane, the sha it is waiting for
    placed = {}

    def free_lane():
        if None in lanes:
            return lanes.index(None)
        lanes.append(None)
        return len(lanes) - 1

    for row, c in enumerate(rows):
        waiting = [i for i, s in enumerate(lanes) if s == c["sha"]]
        lane = waiting[0] if waiting else free_lane()
        for i in waiting:
            lanes[i] = None
        placed[c["sha"]] = (row, lane)
        for n, parent in enumerate(c["parents"]):
            if parent in lanes:
                held = lanes.index(parent)
                if n == 0 and held > lane:  # the leftmost child keeps the line, so the main branch stays in lane 0
                    lanes[held], lanes[lane] = None, parent
                continue
            if n == 0:
                lanes[lane] = parent  # the first parent continues straight down
            else:
                lanes[free_lane()] = parent
    edges, out = [], []
    for row, c in enumerate(rows):
        _, lane = placed[c["sha"]]
        out.append({**c, "row": row, "lane": lane})
        for n, parent in enumerate(c["parents"]):
            to_row, to_lane = placed.get(parent, (len(rows), lane if n == 0 else lane + 1))
            edges.append({"from_row": row, "from_lane": lane, "to_row": to_row, "to_lane": to_lane, "merge": n > 0})
    width = max([c["lane"] for c in out] + [e["to_lane"] for e in edges] + [0]) + 1
    return {"commits": out, "edges": edges, "lanes": width}
