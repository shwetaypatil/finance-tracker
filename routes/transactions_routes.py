from flask import Blueprint, request, jsonify, session
from psycopg2.extras import RealDictCursor
from db import get_db, put_db
from datetime import date
from decimal import Decimal, InvalidOperation

transactions_bp = Blueprint("transactions", __name__)

# ---------------- GET ALL TRANSACTIONS ----------------
@transactions_bp.route("/api/transactions", methods=["GET"])
def get_transactions():
    if "user_id" not in session:
        return jsonify({"error": "Unauthorized"}), 401

    user_id = session["user_id"]

    search = request.args.get("search", "")
    t_type = request.args.get("type", "")
    date_from = request.args.get("from", "")
    date_to = request.args.get("to", "")
    page = request.args.get("page", "1")
    page_size = request.args.get("page_size", "10")

    today = date.today()

    try:
        month = int(request.args.get("month", today.month))
        year = int(request.args.get("year", today.year))

        # Validate month and year
        date(year, month, 1)

    except (ValueError, TypeError):
        return jsonify({"error": "Invalid month or year"}), 400

    try:
        page = max(1, int(page))
    except (TypeError, ValueError):
        page = 1
    try:
        page_size = max(1, min(100, int(page_size)))
    except (TypeError, ValueError):
        page_size = 10

    conn = get_db()
    if conn is None:
        return jsonify({"error": "Database connection failed"}), 500

    cur = conn.cursor(cursor_factory=RealDictCursor)

    base_query = """
        FROM transactions
        WHERE user_id = %s
        AND EXTRACT(MONTH FROM date) = %s
        AND EXTRACT(YEAR FROM date) = %s
    """
    params = [user_id, month, year]

    if search:
        base_query += " AND (title LIKE %s OR category LIKE %s)"
        params.extend([f"%{search}%", f"%{search}%"])

    if t_type:
        base_query += " AND LOWER(type) = %s"
        params.append(t_type.lower())

    if date_from:
        base_query += " AND date >= %s"
        params.append(date_from)

    if date_to:
        base_query += " AND date <= %s"
        params.append(date_to)

    count_query = "SELECT COUNT(*) AS total " + base_query
    cur.execute(count_query, params)
    total = cur.fetchone()["total"] or 0

    offset = (page - 1) * page_size
    data_query = """
        SELECT id, title, category, amount, type, date
    """ + base_query + " ORDER BY date DESC, id DESC LIMIT %s OFFSET %s"
    data_params = params + [page_size, offset]
    cur.execute(data_query, data_params)
    rows = cur.fetchall()

    # Monthly summary for current month
    cur.execute("""
        SELECT
            SUM(CASE WHEN LOWER(type)='income' THEN amount ELSE 0 END) AS income,
            SUM(CASE WHEN LOWER(type)='expense' THEN amount ELSE 0 END) AS expense
        FROM transactions
        WHERE user_id = %s
            AND EXTRACT(MONTH FROM date) = %s
            AND EXTRACT(YEAR FROM date) = %s
    """, (user_id, month, year))
    summary_row = cur.fetchone() or {}
    income = float(summary_row.get("income") or 0)
    expense = float(summary_row.get("expense") or 0)

    cur.close()
    put_db(conn)

    return jsonify({
        "transactions": rows,
        "total": total,
        "page": page,
        "page_size": page_size,
        "month_summary": {
            "income": income,
            "expense": expense,
            "balance": income - expense
        }
    })


# ---------------- ADD TRANSACTION ----------------
@transactions_bp.route("/transactions/add", methods=["POST"])
def add_transaction():
    if "user_id" not in session:
        return jsonify({"error": "Unauthorized"}), 401

    user_id = session["user_id"]
    data = request.json or {}

    required = ["title", "category", "amount", "type", "date"]
    missing = [
        k for k in required
        if k not in data or data[k] is None or (isinstance(data[k], str) and data[k].strip() == "")
    ]
    if missing:
        return jsonify({"error": f"Missing fields: {', '.join(missing)}"}), 400

    conn = get_db()
    if conn is None:
        return jsonify({"error": "Database connection failed"}), 500

    cur = conn.cursor()

    cur.execute("""
        INSERT INTO transactions
        (user_id, title, category, amount, type, date, note)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
    """, (
        user_id,
        data["title"],
        data["category"],
        data["amount"],
        data["type"],
        data["date"],
        data.get("notes") or data.get("note", "")
    ))

    conn.commit()
    cur.close()
    put_db(conn)

    return jsonify({"message": "Transaction added successfully!"})


# ---------------- GET SINGLE TRANSACTION ----------------
@transactions_bp.route("/transactions/<int:id>", methods=["GET"])
def get_single_transaction(id):
    if "user_id" not in session:
        return jsonify({"error": "Unauthorized"}), 401

    user_id = session["user_id"]

    conn = get_db()
    if conn is None:
        return jsonify({"error": "Database connection failed"}), 500

    cur = conn.cursor(cursor_factory=RealDictCursor)

    cur.execute(
        "SELECT * FROM transactions WHERE id = %s AND user_id = %s",
        (id, user_id)
    )
    row = cur.fetchone()

    cur.close()
    put_db(conn)

    return jsonify(row)


# ---------------- UPDATE TRANSACTION ----------------
@transactions_bp.route("/transactions/update/<int:id>", methods=["PUT"])
def update_transaction(id):
    if "user_id" not in session:
        return jsonify({"error": "Unauthorized"}), 401

    user_id = session["user_id"]
    data = request.json or {}

    required = ["title", "category", "amount", "type", "date"]
    missing = [
        k for k in required
        if k not in data or data[k] is None or (isinstance(data[k], str) and data[k].strip() == "")
    ]
    if missing:
        return jsonify({"error": f"Missing fields: {', '.join(missing)}"}), 400

    conn = get_db()
    if conn is None:
        return jsonify({"error": "Database connection failed"}), 500

    cur = conn.cursor()

    cur.execute("""
        UPDATE transactions
        SET title=%s, category=%s, amount=%s, type=%s, date=%s, note=%s
        WHERE id=%s AND user_id=%s
    """, (
        data["title"],
        data["category"],
        data["amount"],
        data["type"],
        data["date"],
        data.get("notes") or data.get("note", ""),
        id,
        user_id
    ))

    conn.commit()
    cur.close()
    put_db(conn)

    return jsonify({"message": "Transaction updated!"})


# ---------------- DELETE TRANSACTION ----------------
@transactions_bp.route("/api/transactions/<int:id>", methods=["DELETE"])
def delete_transaction(id):
    if "user_id" not in session:
        return jsonify({"error": "Unauthorized"}), 401

    user_id = session["user_id"]

    conn = get_db()
    if conn is None:
        return jsonify({"error": "Database connection failed"}), 500

    cur = conn.cursor()

    cur.execute(
        "DELETE FROM transactions WHERE id=%s AND user_id=%s",
        (id, user_id)
    )
    conn.commit()

    cur.close()
    put_db(conn)

    return jsonify({"message": "Transaction deleted successfully!"})

# ---------------- BULK DELETE ----------------

@transactions_bp.route(
    "/api/transactions/bulk-delete",
    methods=["DELETE"]
)
def bulk_delete_transactions():

    if "user_id" not in session:
        return jsonify({"error": "Unauthorized"}), 401

    user_id = session["user_id"]

    data = request.get_json(silent=True) or {}
    ids = data.get("ids", [])

    if (
        not isinstance(ids, list)
        or not ids
        or any(type(i) is not int or i <= 0 for i in ids)
    ):
        return jsonify({
            "error": "Invalid transaction IDs"
        }), 400

    conn = get_db()

    if conn is None:
        return jsonify({
            "error": "Database connection failed"
        }), 500

    cur = conn.cursor()

    try:
        cur.execute("""
            DELETE FROM transactions
            WHERE user_id = %s
            AND id = ANY(%s)
        """, (user_id, ids))

        deleted_count = cur.rowcount

        conn.commit()

        return jsonify({
            "message": f"{deleted_count} transactions deleted successfully"
        })

    except Exception:
        conn.rollback()

        return jsonify({
            "error": "Failed to delete transactions"
        }), 500

    finally:
        cur.close()
        put_db(conn)

# ---------------- BULK UPDATE ----------------

@transactions_bp.route(
    "/api/transactions/bulk-update",
    methods=["PUT"]
)
def bulk_update_transactions():

    if "user_id" not in session:
        return jsonify({"error": "Unauthorized"}), 401

    user_id = session["user_id"]

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Invalid request"}), 400

    transactions = data.get("transactions")

    if (
        not isinstance(transactions, list)
        or not transactions
        or len(transactions) > 10
    ):
        return jsonify({
            "error": "Select between 1 and 10 transactions"
        }), 400

    validated = []
    seen_ids = set()

    try:
        for tx in transactions:

            tx_id = tx["id"]
            title = tx["title"].strip()
            category = tx["category"].strip()
            amount = Decimal(str(tx["amount"]))
            tx_type = tx["type"]
            tx_date = date.fromisoformat(tx["date"])

            if type(tx_id) is not int or tx_id <= 0:
                raise ValueError("Invalid transaction ID")

            if tx_id in seen_ids:
                raise ValueError("Duplicate transaction ID")

            if not title or not category:
                raise ValueError("Title and category are required")

            if not amount.is_finite() or amount <= 0:
                raise ValueError("Amount must be greater than zero")

            if tx_type not in ["Income", "Expense"]:
                raise ValueError("Invalid transaction type")

            seen_ids.add(tx_id)

            validated.append((
                title,
                category,
                amount,
                tx_type,
                tx_date,
                tx_id,
                user_id
            ))

    except (KeyError, TypeError, ValueError,
            AttributeError, InvalidOperation):

        return jsonify({
            "error": "Invalid transaction details"
        }), 400

    conn = get_db()

    if conn is None:
        return jsonify({
            "error": "Database connection failed"
        }), 500

    cur = conn.cursor()

    try:

        for tx in validated:

            cur.execute("""
                UPDATE transactions
                SET title = %s,
                    category = %s,
                    amount = %s,
                    type = %s,
                    date = %s
                WHERE id = %s
                AND user_id = %s
            """, tx)

            if cur.rowcount != 1:

                conn.rollback()

                return jsonify({
                    "error": "One or more transactions were not found"
                }), 404

        conn.commit()

        return jsonify({
            "message": f"{len(validated)} transactions updated successfully"
        })

    except Exception:

        conn.rollback()

        return jsonify({
            "error": "Failed to update transactions"
        }), 500

    finally:

        cur.close()
        put_db(conn)