package com.luminaquadrant.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.MybatisSqlSessionFactoryBuilder;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.Statement;
import java.time.Instant;
import java.util.List;
import javax.sql.DataSource;
import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.SqlSession;
import org.apache.ibatis.session.SqlSessionFactory;
import org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory;
import org.junit.jupiter.api.Test;

/**
 * 真实走过 MyBatis Jdbc3KeyGenerator，验证 {@link TaskMapper#insertBatch(List)} 能将数据库生成的自增主键稳定回填到集合中每一个
 * {@link TaskEntity}。
 */
class TaskMapperBatchKeyTest {

  @Test
  void insertBatchPopulatesGeneratedIdsOnAllEntitiesViaJdbc3KeyGenerator() throws Exception {
    ResultSet keysRs = mock(ResultSet.class);
    ResultSetMetaData keysMeta = mock(ResultSetMetaData.class);
    when(keysRs.getMetaData()).thenReturn(keysMeta);
    when(keysMeta.getColumnCount()).thenReturn(1);
    when(keysRs.next()).thenReturn(true, true, false);
    when(keysRs.getLong(1)).thenReturn(101L, 102L);
    when(keysRs.getObject(1)).thenReturn(101L, 102L);

    PreparedStatement ps = mock(PreparedStatement.class);
    when(ps.execute()).thenReturn(false);
    when(ps.getUpdateCount()).thenReturn(2);
    when(ps.getGeneratedKeys()).thenReturn(keysRs);

    DatabaseMetaData dbMeta = mock(DatabaseMetaData.class);
    when(dbMeta.getDatabaseProductName()).thenReturn("MySQL");

    Connection conn = mock(Connection.class);
    when(conn.getMetaData()).thenReturn(dbMeta);
    when(conn.getAutoCommit()).thenReturn(true);
    when(conn.prepareStatement(anyString(), anyInt())).thenReturn(ps);

    DataSource ds = mock(DataSource.class);
    when(ds.getConnection()).thenReturn(conn);

    MybatisConfiguration config = new MybatisConfiguration();
    config.setMapUnderscoreToCamelCase(true);
    config.setEnvironment(new Environment("test", new JdbcTransactionFactory(), ds));
    config.addMapper(TaskMapper.class);

    SqlSessionFactory factory = new MybatisSqlSessionFactoryBuilder().build(config);

    Instant now = Instant.parse("2026-12-13T08:00:00Z");
    TaskEntity first = new TaskEntity();
    first.setUserId(7L);
    first.setTitle("Batch task 1");
    first.setImportant(true);
    first.setUrgent(false);
    first.setSortOrder(1024L);
    first.setStatus(TaskStatus.TODO);
    first.setPostponeCount(0);
    first.setCreatedAt(now);
    first.setUpdatedAt(now);

    TaskEntity second = new TaskEntity();
    second.setUserId(7L);
    second.setTitle("Batch task 2");
    second.setImportant(false);
    second.setUrgent(true);
    second.setSortOrder(2048L);
    second.setStatus(TaskStatus.TODO);
    second.setPostponeCount(0);
    second.setCreatedAt(now);
    second.setUpdatedAt(now);

    List<TaskEntity> items = List.of(first, second);
    try (SqlSession session = factory.openSession(true)) {
      TaskMapper mapper = session.getMapper(TaskMapper.class);
      int inserted = mapper.insertBatch(items);
      assertThat(inserted).isEqualTo(2);
    }

    assertThat(first.getId()).isEqualTo(101L);
    assertThat(second.getId()).isEqualTo(102L);
    assertThat(items).extracting(TaskEntity::getId).doesNotContainNull().doesNotHaveDuplicates();
    // 确认 SQL 确实请求了 RETURN_GENERATED_KEYS
    org.mockito.Mockito.verify(conn)
        .prepareStatement(
            anyString(), org.mockito.ArgumentMatchers.eq(Statement.RETURN_GENERATED_KEYS));
  }
}
