package com.keshi.kotoba.exam;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ExamProgressRepository extends JpaRepository<ExamProgress, Long> {

    /** 这个人所有卷子的进度，列表页显示做到第几题。 */
    @Query("""
            select p from ExamProgress p
            where p.examId in (select e.id from Exam e where e.ownerId = :ownerId)""")
    List<ExamProgress> findByOwner(@Param("ownerId") Long ownerId);

    /** 存进度前锁住这一行：比过版本再改，两台设备同时存不会都当自己是在最新那版上改的。 */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from ExamProgress p where p.examId = :examId")
    Optional<ExamProgress> findForUpdate(@Param("examId") Long examId);
}
