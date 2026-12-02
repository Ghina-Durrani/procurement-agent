"""Passwords that are long enough but still among the first an attacker tries (D-011).

NIST SP 800-63B asks to refuse passwords found in lists of commonly used or breached
passwords. This is a small offline list of well-known ones of 12 characters or more, compared
without case; a full breached-password check (for example a k-anonymity API) would need a
network call, which this project does not make.
"""

COMMON_PASSWORDS = frozenset(
    {
        "123456789012",
        "1234567890123",
        "12345678901234",
        "123456789qwerty",
        "1q2w3e4r5t6y",
        "1q2w3e4r5t6y7u",
        "1qaz2wsx3edc",
        "1qaz2wsx3edc4rfv",
        "aaaaaaaaaaaa",
        "abc123abc123",
        "abcd1234abcd",
        "abcdefghijkl",
        "admin1234567",
        "administrator",
        "administrator1",
        "changeme1234",
        "correcthorsebatterystaple",
        "football1234",
        "iloveyou1234",
        "letmein12345",
        "letmein123456",
        "password1234",
        "password12345",
        "password123456",
        "password@123",
        "password@1234",
        "password!123",
        "passwordpassword",
        "pakistan1234",
        "pakistan12345",
        "pakistan@123",
        "qwerty123456",
        "qwertyuiop12",
        "qwertyuiop123",
        "qwertyuiopasdf",
        "superman1234",
        "trustno11234",
        "welcome12345",
        "welcome@1234",
        "welcome123456",
        "zaq12wsxcde3",
    }
)


def is_common(password: str) -> bool:
    lowered = password.lower()
    # A single repeated character ("xxxxxxxxxxxx") is as weak as any listed password.
    return lowered in COMMON_PASSWORDS or len(set(lowered)) == 1
