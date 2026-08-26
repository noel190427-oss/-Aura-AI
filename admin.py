import sys
import argparse
from database import SessionLocal, User, init_db
from auth import get_password_hash

def set_user_pro(username: str, is_pro: bool = True):
    init_db()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == username).first()
        if not user:
            print(f"[-] Benutzer '{username}' nicht gefunden.")
            return False
        user.is_pro = is_pro
        db.commit()
        status_str = "PRO" if is_pro else "FREE"
        print(f"[+] Status fuer '{username}' erfolgreich auf {status_str} gesetzt!")
        return True
    finally:
        db.close()

def list_users():
    init_db()
    db = SessionLocal()
    try:
        users = db.query(User).all()
        print("\n--- Registrierte Benutzer ---")
        for u in users:
            pro_badge = "[PRO]" if u.is_pro else "[FREE]"
            print(f"ID: {u.id:2d} | Username: {u.username:<15} | Status: {pro_badge}")
        print("-----------------------------\n")
    finally:
        db.close()

def create_user_cli(username, password, is_pro=True):
    init_db()
    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.username == username).first()
        if existing:
            existing.is_pro = is_pro
            existing.hashed_password = get_password_hash(password)
            db.commit()
            print(f"[+] Bestehender Benutzer '{username}' aktualisiert (Passwort geaendert & PRO: {is_pro}).")
        else:
            new_user = User(
                username=username,
                hashed_password=get_password_hash(password),
                is_pro=is_pro
            )
            db.add(new_user)
            db.commit()
            print(f"[+] Benutzer '{username}' neu erstellt mit PRO: {is_pro}!")
    finally:
        db.close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Gemini Studio Admin CLI")
    parser.add_argument("--set-pro", help="Benutzername zum Upgraden auf PRO")
    parser.add_argument("--revoke-pro", help="PRO-Status eines Nutzers entziehen")
    parser.add_argument("--create", nargs=2, metavar=("USERNAME", "PASSWORD"), help="Neuen User direkt als PRO anlegen")
    parser.add_argument("--list", action="store_true", help="Alle registrierten Nutzer auflisten")

    args = parser.parse_args()

    if args.set_pro:
        set_user_pro(args.set_pro, True)
    elif args.revoke_pro:
        set_user_pro(args.revoke_pro, False)
    elif args.create:
        create_user_cli(args.create[0], args.create[1], True)
    elif args.list:
        list_users()
    else:
        parser.print_help()
