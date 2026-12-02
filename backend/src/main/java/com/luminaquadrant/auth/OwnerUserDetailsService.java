package com.luminaquadrant.auth;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

@Service
public class OwnerUserDetailsService implements UserDetailsService {

  private final UserMapper userMapper;

  public OwnerUserDetailsService(UserMapper userMapper) {
    this.userMapper = userMapper;
  }

  @Override
  public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
    UserEntity user =
        userMapper.selectOne(
            Wrappers.<UserEntity>lambdaQuery().eq(UserEntity::getUsername, username));
    if (user == null) {
      throw new UsernameNotFoundException("User not found");
    }
    return OwnerPrincipal.from(user);
  }
}
