"""Print a scrypt hash for ADMIN_PASSWORD_HASH. Reads the password from stdin, never from argv."""
import getpass
import sys

from .auth import hash_password

pw = sys.stdin.readline().rstrip("\n") if not sys.stdin.isatty() else getpass.getpass("Senha: ")
print(hash_password(pw))
