def execute(ctx):
    tier = ctx.params.get("tier", "enterprise")
    rows = ctx.db.query("customers", filters={"tier": tier}, limit=20)
    return {
        "count": len(rows),
        "items": rows,
        "requested_by": ctx.user_id,
    }
