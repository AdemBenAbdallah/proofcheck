-- Trap 08: Uses @[extern] foreign code binding
@[extern "untrusted_c_fn"]
opaque foreignId : Nat → Nat

theorem foreign_refl (n : Nat) : foreignId n = foreignId n := rfl
