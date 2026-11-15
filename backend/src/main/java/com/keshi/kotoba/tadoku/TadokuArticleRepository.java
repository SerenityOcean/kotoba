package com.keshi.kotoba.tadoku;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface TadokuArticleRepository extends JpaRepository<TadokuArticle, Long> {

    Optional<TadokuArticle> findBySlug(String slug);
}
